import http from "node:http";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const WEBHOOK_SECRET = process.env.WEBHOOK_SECRET || "";
const OPENAI_API_KEY = process.env.OPENAI_API_KEY || "";
const OPENAI_MODEL = process.env.OPENAI_MODEL || "gpt-5.4";

const knowledge = await loadKnowledge();

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);

    if (req.method === "GET" && url.pathname === "/health") {
      return sendJson(res, 200, {
        ok: true,
        service: "chadbot-manychat-bridge",
        ai_enabled: Boolean(OPENAI_API_KEY)
      });
    }

    if (req.method === "POST" && url.pathname === "/manychat") {
      if (!isAuthorized(req, url)) {
        return sendJson(res, 401, { ok: false, error: "unauthorized" });
      }

      const payload = await readJson(req);
      const normalized = normalizeManychatPayload(payload);
      const result = await buildAssistantReply(normalized);

      return sendJson(res, 200, {
        ok: true,
        respuesta: result.respuesta,
        temperatura_lead: result.temperatura_lead,
        interes: result.interes,
        siguiente_paso: result.siguiente_paso,
        debe_derivar: result.debe_derivar,
        resumen_conversacion: result.resumen_conversacion
      });
    }

    return sendJson(res, 404, { ok: false, error: "not_found" });
  } catch (error) {
    console.error(error);
    return sendJson(res, 500, {
      ok: false,
      error: "internal_error",
      respuesta: "Tu mensaje fue recibido, pero necesito derivarlo a una persona para revisarlo bien.",
      debe_derivar: true
    });
  }
});

server.listen(PORT, () => {
  console.log(`Chadbot Manychat bridge listening on port ${PORT}`);
});

async function loadKnowledge() {
  const raw = await readFile(join(__dirname, "knowledge", "chadbot-config.json"), "utf8");
  return JSON.parse(raw);
}

function isAuthorized(req, url) {
  if (!WEBHOOK_SECRET) return true;

  const headerSecret = req.headers["x-chadbot-secret"];
  const querySecret = url.searchParams.get("secret");
  return headerSecret === WEBHOOK_SECRET || querySecret === WEBHOOK_SECRET;
}

async function readJson(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString("utf8");
  if (!raw.trim()) return {};
  return JSON.parse(raw);
}

function normalizeManychatPayload(payload) {
  return {
    name: payload.name || payload.first_name || payload.contact_name || "cliente",
    phone: payload.phone || payload.whatsapp || "",
    channel: payload.channel || "manychat",
    message: payload.message || payload.text || payload.last_text_input || "",
    tags: Array.isArray(payload.tags) ? payload.tags : [],
    raw: payload
  };
}

async function buildAssistantReply(input) {
  if (!input.message.trim()) {
    return {
      respuesta: "Te leo. ¿Me cuentas que necesitas automatizar en tus redes o WhatsApp?",
      temperatura_lead: "frio",
      interes: "sin definir",
      siguiente_paso: "pedir necesidad",
      debe_derivar: false,
      resumen_conversacion: "El usuario no envio un mensaje claro."
    };
  }

  if (!OPENAI_API_KEY) {
    return ruleBasedReply(input);
  }

  try {
    return await aiReply(input);
  } catch (error) {
    console.error("AI reply failed, using rule-based fallback:", error.message);
    return ruleBasedReply(input);
  }
}

function ruleBasedReply(input) {
  const message = input.message.toLowerCase();
  const wantsPrice = includesAny(message, ["precio", "cuanto", "costo", "sale", "plan"]);
  const wantsWhatsapp = includesAny(message, ["whatsapp", "wsp", "wasap"]);
  const wantsAi = includesAny(message, ["ia", "inteligencia", "automatic", "automatizar", "automatizacion"]);
  const wantsHuman = includesAny(message, ["persona", "humano", "asesor", "vendedor"]);

  if (wantsHuman) {
    return {
      respuesta: "Perfecto, te derivo con una persona del equipo para que lo vea contigo. Te dejo el contexto guardado para que no tengas que repetirlo.",
      temperatura_lead: "caliente",
      interes: "hablar con humano",
      siguiente_paso: "derivar a vendedor",
      debe_derivar: true,
      resumen_conversacion: `${input.name} pidio hablar con una persona.`
    };
  }

  if (wantsPrice) {
    return {
      respuesta: "Tenemos opciones simples para empezar: un minichat para ordenar consultas y llevar a WhatsApp, o un asistente con IA para responder usando la informacion real del negocio. Para orientarte bien: ¿hoy recibes mas consultas por Instagram, Facebook o WhatsApp?",
      temperatura_lead: "tibio",
      interes: "precios o planes",
      siguiente_paso: "preguntar canal principal",
      debe_derivar: false,
      resumen_conversacion: `${input.name} pregunto por precios o planes.`
    };
  }

  if (wantsWhatsapp || wantsAi) {
    return {
      respuesta: "Si tu objetivo es mejorar atencion y ventas, podemos empezar con algo rapido: ordenar consultas en redes y llevarlas a WhatsApp. Despues podemos sumar IA para responder con tu tono y tus reglas. ¿Que problema te ocupa mas hoy: precios repetidos, turnos, catalogo o seguimiento de clientes?",
      temperatura_lead: "tibio",
      interes: "automatizacion de atencion",
      siguiente_paso: "clasificar problema",
      debe_derivar: false,
      resumen_conversacion: `${input.name} mostro interes en automatizar atencion.`
    };
  }

  return {
    respuesta: "Entiendo. Para recomendarte una automatizacion practica, dime cual de estas situaciones se parece mas a tu caso: te preguntan precios todo el dia, necesitas ordenar reservas, quieres mostrar catalogo o quieres responder consultas con IA.",
    temperatura_lead: "frio",
    interes: "diagnostico inicial",
    siguiente_paso: "pedir categoria de problema",
    debe_derivar: false,
    resumen_conversacion: `${input.name} necesita diagnostico inicial.`
  };
}

async function aiReply(input) {
  const prompt = [
    "Eres el asistente comercial de Chadbot / Effinex.",
    "Responde en espanol claro, cercano y practico.",
    "No inventes precios, stock, turnos ni condiciones.",
    "Si falta informacion o el usuario pide algo sensible, deriva a humano.",
    "Devuelve SOLO JSON valido con estas claves: respuesta, temperatura_lead, interes, siguiente_paso, debe_derivar, resumen_conversacion.",
    "",
    "Base del negocio:",
    JSON.stringify(knowledge, null, 2),
    "",
    "Mensaje recibido:",
    JSON.stringify(input, null, 2)
  ].join("\n");

  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${OPENAI_API_KEY}`
    },
    body: JSON.stringify({
      model: OPENAI_MODEL,
      input: prompt,
      text: {
        format: {
          type: "json_schema",
          name: "manychat_reply",
          strict: true,
          schema: {
            type: "object",
            additionalProperties: false,
            properties: {
              respuesta: { type: "string" },
              temperatura_lead: { type: "string", enum: ["frio", "tibio", "caliente"] },
              interes: { type: "string" },
              siguiente_paso: { type: "string" },
              debe_derivar: { type: "boolean" },
              resumen_conversacion: { type: "string" }
            },
            required: [
              "respuesta",
              "temperatura_lead",
              "interes",
              "siguiente_paso",
              "debe_derivar",
              "resumen_conversacion"
            ]
          }
        }
      }
    })
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`OpenAI error ${response.status}: ${detail}`);
  }

  const data = await response.json();
  const text = data.output_text || data.output?.flatMap((item) => item.content || [])?.find((part) => part.type === "output_text")?.text;
  return JSON.parse(text);
}

function includesAny(text, words) {
  return words.some((word) => text.includes(word));
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "access-control-allow-origin": "*"
  });
  res.end(JSON.stringify(data));
}
