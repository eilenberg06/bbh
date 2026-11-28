// Liveness check for container platforms (Railway's healthcheckPath).
export const dynamic = "force-dynamic";

export function GET() {
  return Response.json({ ok: true });
}
