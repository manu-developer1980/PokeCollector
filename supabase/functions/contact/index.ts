// Formulario de contacto vía Brevo (migración desde Render, 2026-12-30).
// Ruta: POST /functions/v1/contact  { name, email, subject, message }
// Sustituye a /api/contact/send. El envoltorio /api/brevo/* NO se migra (relay abierto).

const ALLOWED_ORIGINS = new Set([
  "http://localhost:5173",
  "http://localhost:5174",
  "https://poke-collector.netlify.app",
  "https://pokecollector.netlify.app",
]);

const hits = new Map<string, { count: number; reset: number }>();
function rateLimited(ip: string): boolean {
  const now = Date.now();
  const entry = hits.get(ip);
  if (!entry || entry.reset < now) {
    hits.set(ip, { count: 1, reset: now + 10 * 60 * 1000 });
    return false;
  }
  entry.count++;
  return entry.count > 3;
}

function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("origin") ?? "";
  return {
    "Access-Control-Allow-Origin": ALLOWED_ORIGINS.has(origin) ? origin : "https://poke-collector.netlify.app",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, apikey",
    "Vary": "Origin",
  };
}

function json(req: Request, body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(req), "Content-Type": "application/json" },
  });
}

const sanitize = (text: string): string =>
  text.trim().replace(/[<>"'&]/g, (m) =>
    ({ "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#x27;", "&": "&amp;" }[m] ?? m));

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders(req) });
  if (req.method !== "POST") return json(req, { success: false, error: "Method not allowed" }, 405);

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (rateLimited(ip)) return json(req, { success: false, error: "Too many requests" }, 429);

  let body: any;
  try {
    body = await req.json();
  } catch {
    return json(req, { success: false, error: "JSON no válido" }, 400);
  }
  const { name, email, subject, message } = body ?? {};
  if (!name || !email || !subject || !message) {
    return json(req, { success: false, error: "Todos los campos son requeridos" }, 400);
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return json(req, { success: false, error: "El formato del email no es válido" }, 400);
  }
  if (name.length > 100) return json(req, { success: false, error: "El nombre no puede exceder 100 caracteres" }, 400);
  if (subject.length > 200) return json(req, { success: false, error: "El asunto no puede exceder 200 caracteres" }, 400);
  if (message.length > 2000) return json(req, { success: false, error: "El mensaje no puede exceder 2000 caracteres" }, 400);

  const brevoKey = Deno.env.get("BREVO_API_KEY") ?? "";
  if (!brevoKey) return json(req, { success: false, error: "Servicio de email no configurado" }, 500);

  const data = {
    name: sanitize(String(name)),
    email: sanitize(String(email)),
    subject: sanitize(String(subject)),
    message: sanitize(String(message)),
  };

  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": brevoKey, "Content-Type": "application/json", "Accept": "application/json" },
    body: JSON.stringify({
      sender: { email: Deno.env.get("SENDER_EMAIL") ?? "noreply@pokecollector.com", name: "PokeCollector" },
      to: [{ email: Deno.env.get("CONTACT_EMAIL") ?? "contact@pokecollector.com", name: "PokeCollector Support" }],
      replyTo: { email: data.email, name: data.name },
      subject: `📧 Nuevo mensaje de contacto: ${data.subject}`,
      htmlContent: `<p><strong>Nombre:</strong> ${data.name}</p><p><strong>Email:</strong> ${data.email}</p><p><strong>Asunto:</strong> ${data.subject}</p><p>${data.message}</p>`,
      textContent: `Nombre: ${data.name}\nEmail: ${data.email}\nAsunto: ${data.subject}\n\n${data.message}`,
    }),
  });

  if (!res.ok) return json(req, { success: false, error: "Error interno del servidor al enviar el mensaje" }, 500);
  const result = await res.json().catch(() => ({}));
  return json(req, { success: true, message: "Mensaje enviado correctamente", messageId: result.messageId });
});
