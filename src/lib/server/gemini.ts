import "server-only";

type Part = { text: string } | { inlineData: { mimeType: string; data: string } };

const STRING_LIST = { type: "ARRAY", items: { type: "STRING" } };

/** `json` asks for a JSON reply: `true` for a list of strings, or a schema for anything else. */
export async function askGemini(parts: Part[], json: boolean | object = false): Promise<string> {
  const model = process.env.GEMINI_MODEL || "gemini-flash-latest";
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": process.env.GEMINI_API_KEY ?? "",
      },
      body: JSON.stringify({
        contents: [{ role: "user", parts }],
        generationConfig: {
          temperature: 0.1,
          ...(json && {
            responseMimeType: "application/json",
            responseSchema: json === true ? STRING_LIST : json,
          }),
        },
      }),
      signal: AbortSignal.timeout(55_000),
    },
  );
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const data = await res.json();
  const out: { text?: string; thought?: boolean }[] = data.candidates?.[0]?.content?.parts ?? [];
  return out.filter((p) => !p.thought).map((p) => p.text ?? "").join("");
}
