// Which version of the app is live, so an open one knows when there's a newer
// one (src/lib/fresh.ts). Made once per version, so it's free to ask.
export function GET() {
  return Response.json({ version: process.env.APP_VERSION });
}
