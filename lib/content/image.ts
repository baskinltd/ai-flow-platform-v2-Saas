import { promises as fs } from "node:fs";
import path from "node:path";
import { MEDIA_DIR } from "./video";

/**
 * Generates crisp marketing visuals via Google Gemini Native Image Generation
 * ("Nano Banana" — `gemini-2.5-flash-image`) using the workspace's existing
 * `GEMINI_API_KEY` / `GeminiAPIKey`. Separate API quota from chat assistants.
 */
export function isNanoBananaReady(): boolean {
  return Boolean(
    process.env.GEMINI_API_KEY?.trim() ||
    process.env.GeminiAPIKey?.trim() ||
    process.env.GOOGLE_API_KEY?.trim(),
  );
}

export async function generateNanoBananaImage(input: {
  id: string;
  prompt: string;
  aspectRatio?: "1:1" | "9:16" | "4:5";
}): Promise<{ filePath: string; publicPath: string } | null> {
  const apiKey = (
    process.env.GEMINI_API_KEY ||
    process.env.GeminiAPIKey ||
    process.env.GOOGLE_API_KEY
  )?.trim();
  if (!apiKey) return null;

  const model = process.env.GEMINI_IMAGE_MODEL || "gemini-2.5-flash-image";
  const aspectNote =
    input.aspectRatio === "9:16"
      ? "Vertical 9:16 portrait composition for Instagram Reels / TikTok."
      : "Clean high-resolution social media visual.";

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [
                {
                  text: `Create a modern, high-converting, studio-lit marketing image without garbled text. ${aspectNote}\nSubject: ${input.prompt.slice(0, 400)}`,
                },
              ],
            },
          ],
          generationConfig: {
            responseModalities: ["IMAGE", "TEXT"],
          },
        }),
        signal: AbortSignal.timeout(25_000),
      },
    );

    if (!res.ok) return null;
    const data = (await res.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ inlineData?: { data?: string; mimeType?: string } }> };
      }>;
    };
    const inline = data.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData;
    if (!inline?.data) return null;

    const ext = inline.mimeType?.includes("jpeg") || inline.mimeType?.includes("jpg") ? "jpg" : "png";
    const filename = `${input.id}.${ext}`;
    const dir = MEDIA_DIR();
    await fs.mkdir(dir, { recursive: true });
    const filePath = path.join(/*turbopackIgnore: true*/ dir, filename);
    await fs.writeFile(filePath, Buffer.from(inline.data, "base64"));

    return {
      filePath,
      publicPath: `/api/media/${filename}`,
    };
  } catch {
    return null;
  }
}
