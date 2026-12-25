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
      try {
        const res = await fetch(target.url);
        const latency = Date.now() - start;
        return {
          id: target.id,
          url: target.url,
          statusCode: res.status,
          ok: res.ok,
          latencyMs: latency,
          timestamp: new Date().toISOString(),
        };
      } catch (error) {
        return {
          id: target.id,
          url: target.url,
          statusCode: 0,
          ok: false,
          latencyMs: Date.now() - start,
          error: error.message,
          timestamp: new Date().toISOString(),
        };
      }
    }),
  );

  const command = new PutCommand({
    TableName: TABLE_NAME,
    Item: results,
  });

  await Promise.allSettled(
    results.map((r) =>
      docClient.send(
        new PutCommand({
          TableName: TABLE_NAME,
          Item: r.value,
        }),
      ),
    ),
  );
};
