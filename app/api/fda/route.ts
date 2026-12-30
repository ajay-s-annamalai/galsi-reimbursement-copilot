import { FdaUnavailable, lookup, normalizeNumber } from "@/lib/fda";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const raw = new URL(request.url).searchParams.get("number") ?? "";
  const id = normalizeNumber(raw);
  if (!id) {
    return Response.json(
      { message: "A 510(k) number is a K followed by six digits, like K123456." },
      { status: 400 },
    );
  }
  try {
    const record = await lookup(id);
    if (record) return Response.json(record);
    return Response.json(
      { message: `We couldn't find ${id} in the FDA records we searched. Check it for a typo.` },
      { status: 404 },
    );
  } catch (error) {
    const message = error instanceof FdaUnavailable ? error.message : "The FDA lookup failed. Try again.";
    return Response.json({ message }, { status: 502 });
  }
}
