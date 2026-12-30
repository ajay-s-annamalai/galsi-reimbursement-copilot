import Anthropic from "@anthropic-ai/sdk";
import { KEY_HEADER, looksLikeKey } from "@/lib/key";

export const dynamic = "force-dynamic";

/** Says whether .env.local has a key, without revealing it. */
export async function GET() {
  return Response.json({ onServer: Boolean(process.env.ANTHROPIC_API_KEY?.trim()) });
}

/** Tests a pasted key by listing models, which costs nothing. */
export async function POST(request: Request) {
  const apiKey = request.headers.get(KEY_HEADER)?.trim() ?? "";
  const fail = (message: string, status: number) => Response.json({ message }, { status });
  if (!looksLikeKey(apiKey)) return fail("That doesn't look like a Claude API key. It should start with sk-ant-.", 400);
  try {
    await new Anthropic({ apiKey, authToken: null, timeout: 15000, maxRetries: 1 }).models.list({ limit: 1 });
    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) {
      return fail("Claude rejected this key. Check that you copied all of it.", 401);
    }
    if (error instanceof Anthropic.PermissionDeniedError) {
      return fail("This key doesn't have permission to use Claude's models.", 403);
    }
    return fail("Couldn't check the key with Claude. Check your connection and try again.", 502);
  }
}
