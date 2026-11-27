const http = require("http");

async function testStockUpdate() {
  const payload = JSON.stringify({
    action: "edit",
    id: "netflix-premium-key",
    name: "Netflix Premium 4K UHD Key (1 Month Private Profile)",
    category: "Streaming",
    price: 199,
    originalPrice: 649,
    stockCount: 15,
    inStock: true,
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

testStockUpdate().catch(console.error);
