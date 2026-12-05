import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createReferenceExecution, pollReferenceExecution } from "../lib/server/judge";
import { ApiError } from "../lib/server/http";
test("reference adapter reuses auth and preserves private Unicode input with bounded isolated execution", async (t) => {
    const old = { url: process.env.JUDGE0_URL, token: process.env.JUDGE0_AUTH_TOKEN };
    let mode = "ok";
    let requests = 0;
    const server = createServer(async (req, res) => {
        requests++;
        assert.equal(req.headers["x-auth-token"], "synthetic-test-token");
        res.setHeader("Content-Type", "application/json");
        if (mode === "unavailable") {
            res.statusCode = 503;
            res.end('{"private":"must not propagate"}');
            return;
        }
        if (req.method === "POST") {
            assert.equal(req.url, "/submissions?base64_encoded=true&wait=false");
            let body = "";
            for await (const chunk of req)
                body += chunk;
            const data = JSON.parse(body);
            assert.equal(Buffer.from(data.source_code, "base64").toString(), "print('हैलो')");
            assert.equal(Buffer.from(data.stdin, "base64").toString(), "héllo\n");
            assert.equal(data.language_id, 71);
            assert.equal(data.cpu_time_limit, 2);
            assert.equal(data.wall_time_limit, 5);
            assert.equal(data.memory_limit, 128000);
            assert.equal(data.max_processes_and_or_threads, 32);
            assert.equal(data.max_file_size, 256);
            assert.equal(data.enable_network, false);
            assert.equal("expected_output" in data, false);
            res.end('{"token":"synthetic-receipt"}');
        }
        else {
            const url = new URL(req.url!, "http://local");
            assert.equal(url.searchParams.get("fields"), "status,stdout,time,memory");
            assert.equal(url.searchParams.get("base64_encoded"), "true");
            res.end(JSON.stringify({ status: { id: 3, description: "Accepted" }, stdout: Buffer.from("हैलो\n").toString("base64"), time: "0.05", memory: 7312 }));
        }
    });
    await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
    const address = server.address();
    if (!address || typeof address === "string")
        throw Error();
    process.env.JUDGE0_URL = `http://127.0.0.1:${address.port}`;
    process.env.JUDGE0_AUTH_TOKEN = "synthetic-test-token";
    try {
        const token = await createReferenceExecution({ languageId: 71, source: "print('हैलो')", stdin: "héllo\n", cpuTimeMs: 2000, wallTimeMs: 5000, memoryKb: 128000 });
        assert.equal(token, "synthetic-receipt");
        const result = await pollReferenceExecution(token);
        assert.equal(result.stdout, "हैलो\n");
        assert.equal(result.memory, 7312);
        mode = "unavailable";
        await assert.rejects(() => pollReferenceExecution(token), e => e instanceof ApiError && e.status === 502 && !e.message.includes("private"));
        assert.equal(requests, 3);
    }
    finally {
        if (old.url === undefined)
            delete process.env.JUDGE0_URL;
        else
            process.env.JUDGE0_URL = old.url;
        if (old.token === undefined)
            delete process.env.JUDGE0_AUTH_TOKEN;
        else
            process.env.JUDGE0_AUTH_TOKEN = old.token;
        await new Promise<void>(r => server.close(() => r()));
    }
});
