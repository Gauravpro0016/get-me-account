const http = require("http");

async function testAddStock() {
  const payload = JSON.stringify({
    id: "spotify-premium-key",
    action: "add_stock",
    stockItems: [
      { key: "SPOTIFY-TEST-KEY-1111", email: "user1@spotify.test" },
      { key: "SPOTIFY-TEST-KEY-2222", email: "user2@spotify.test" },
      { key: "SPOTIFY-TEST-KEY-3333", email: "user3@spotify.test" }
    ]
  });

  const options = {
    hostname: "localhost",
    port: 3000,
    path: "/api/admin/products",
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      "x-admin-password": "123",
      "Content-Length": Buffer.byteLength(payload)
    }
  };

  return new Promise((resolve, reject) => {
    const req = http.request(options, (res) => {
      let data = "";
      res.on("data", (chunk) => { data += chunk; });
      res.on("end", () => {
        console.log(`Status: ${res.statusCode}`);
        console.log(`Response: ${data}`);
        resolve();
      });
    });
    req.on("error", reject);
    req.write(payload);
    req.end();
  });
}

testAddStock().catch(console.error);
