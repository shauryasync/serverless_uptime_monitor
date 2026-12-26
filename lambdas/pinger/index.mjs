import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, PutCommand } from "@aws-sdk/lib-dynamodb";

const client = new DynamoDBClient({ region: process.env.AWS_REGION });
const docClient = DynamoDBDocumentClient.from(client);

const TABLE_NAME = process.env.TABLE_NAME;
const TARGETS = JSON.parse(process.env.TARGETS || "[]");

export const handler = async (event) => {
  const results = await Promise.allSettled(
    TARGETS.map(async (target) => {
      const start = Date.now();
      await res.body?.cancel();
      try {
        const res = await fetch(target.url, {
          signal: AbortSignal.timeout(75000),
        });
        const now = Date.now();
        const latency = now - start;
        const isUp = res.ok;
        const status = isUp ? "UP" : "DOWN";
        const isColdStart = isUp && latency > 3000;
        const error = isUp ? null : `Http ${res.status}`;
        return {
          serviceId: target.id,
          status,
          expiresAt: Math.floor(now / 1000) + 30 * 24 * 60 * 60,
          statusCode: res.status,
          latencyMs: latency,
          isColdStart,
          error,
          timestamp: now,
        };
      } catch (err) {
        const now = Date.now();
        return {
          serviceId: target.id,
          status: "DOWN",
          expiresAt: Math.floor(now / 1000) + 30 * 24 * 60 * 60,
          statusCode: 0,
          latencyMs: now - start,
          isColdStart: false,
          error:
            err.name === "TimeoutError" ? "Timeout after 75s" : err.message,
          timestamp: now,
        };
      }
    }),
  );

  const items = results
    .filter((r) => r.status === "fulfilled")
    .map((r) => r.value);

  const writes = await Promise.allSettled(
    items.map((Item) =>
      docClient.send(new PutCommand({ TableName: TABLE_NAME, Item })),
    ),
  );
  writes.forEach((w, i) => {
    if (w.status === "rejected") {
      console.error(`Write failed for ${items[i].serviceId}:`, w.reason);
    }
  });
  return { checked: items.length, results: items };
};
