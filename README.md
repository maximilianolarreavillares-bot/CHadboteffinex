# Chadbot Manychat Bridge

Este puente recibe mensajes desde Manychat, consulta la ficha de Chadbot y devuelve una respuesta lista para usar en el flujo.

## Que hace

- Recibe un `POST` desde Manychat en `/manychat`.
- Lee el mensaje del usuario.
- Devuelve:
  - `respuesta`
  - `temperatura_lead`
  - `interes`
  - `siguiente_paso`
  - `debe_derivar`
  - `resumen_conversacion`
- Si hay `OPENAI_API_KEY`, usa IA.
- Si no hay `OPENAI_API_KEY`, usa respuestas de prueba basadas en reglas.

## Archivos

- `server.js`: servidor del webhook.
- `knowledge/chadbot-config.json`: base de conocimiento inicial.
- `.env.example`: variables necesarias.
- `test-payload.json`: ejemplo de mensaje entrante.

## Variables

```text
PORT=3000
WEBHOOK_SECRET=cambia-este-secreto
OPENAI_API_KEY=tu_clave_openai
OPENAI_MODEL=gpt-5.4
```

`WEBHOOK_SECRET` sirve para que solo Manychat pueda llamar el endpoint. No lo compartas publicamente.

## Como probar localmente

```bash
npm start
```

Luego probar:

```bash
curl -X POST "http://localhost:3000/manychat?secret=cambia-este-secreto" \
  -H "Content-Type: application/json" \
  -d @test-payload.json
```

## Como conectarlo con Manychat

1. Publica este proyecto en un servicio con URL HTTPS, por ejemplo Render, Railway, Fly.io o similar.
2. Copia la URL publica. Ejemplo:

```text
https://tu-puente.onrender.com/manychat?secret=cambia-este-secreto
```

3. En Manychat, dentro de un flujo, agrega una accion de solicitud externa o webhook.
4. Metodo: `POST`.
5. Header:

```text
Content-Type: application/json
```

6. Body sugerido:

```json
{
  "name": "{{first_name}}",
  "phone": "{{phone}}",
  "channel": "manychat",
  "message": "{{last_text_input}}",
  "tags": []
}
```

7. Guarda la respuesta del webhook en campos personalizados de Manychat:

```text
respuesta -> ultima_respuesta_ia
temperatura_lead -> temperatura_lead
interes -> interes
siguiente_paso -> siguiente_paso
debe_derivar -> debe_derivar
resumen_conversacion -> resumen_conversacion
```

8. Envia al usuario el campo:

```text
{{ultima_respuesta_ia}}
```

9. Si `debe_derivar` es verdadero, avisa a un vendedor o mueve la conversacion a atencion humana.

## Primer flujo recomendado

1. Usuario escribe en Instagram o WhatsApp.
2. Manychat guarda el texto.
3. Manychat llama a `/manychat`.
4. El puente devuelve respuesta y estado comercial.
5. Manychat envia `ultima_respuesta_ia`.
6. Si el lead esta caliente, Manychat etiqueta y avisa.

## Importante

No guardes claves, tokens ni datos sensibles dentro del codigo. Usa variables de entorno del servicio donde lo despliegues.
