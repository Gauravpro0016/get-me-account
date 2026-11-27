const http = require("http");

function request(options, body) {
  return new Promise((resolve, reject) => {
    const req = http.request(options, (res) => {
      let data = "";
      res.on("data", (chunk) => { data += chunk; });
      res.on("end", () => {
        try {
          resolve({ status: res.statusCode, data: JSON.parse(data) });
        } catch {
          resolve({ status: res.statusCode, data });
        }
      });
    });
    req.on("error", reject);
    if (body) req.write(typeof body === "string" ? body : JSON.stringify(body));
    req.end();
  });
}

async function runTest() {
  console.log("=== RUNNING E2E STOCK UPDATE & VERIFICATION CYCLE ===");
  const targetId = "gta-v-premium-key";

  // Step 1: Update stock to 25 units via PUT /api/admin/products
  console.log("\n1. Updating stock for " + targetId + " to 25 units...");
  const updateRes = await request(
    {
      hostname: "localhost",
      port: 3000,
      path: "/api/admin/products",
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        "x-admin-password": "123",
      },
    },
    {
      action: "edit",
      id: targetId,
      name: "Grand Theft Auto V: Premium Edition Key (PC)",
      category: "Gaming",
      price: 399,
      originalPrice: 1999,
      stockCount: 25,
      inStock: true,
    }
  );
  console.log("PUT status:", updateRes.status, "success:", updateRes.data.success);
  if (!updateRes.data.success) throw new Error("Failed to update stock");

  // Step 2: Verify /api/products
  console.log("\n2. Checking public /api/products...");
  const prodRes = await request({ hostname: "localhost", port: 3000, path: "/api/products", method: "GET" });
  const gtaProd = prodRes.data.products.find((p) => p.id === targetId);
  console.log(` -> Found product: inStock=${gtaProd?.inStock}, stockCount=${gtaProd?.stockCount}`);
  if (gtaProd?.stockCount !== 25 || !gtaProd?.inStock) throw new Error("Public products stock mismatch!");

  // Step 3: Verify /api/check-stock
  console.log("\n3. Checking /api/check-stock?productId=" + targetId + "...");
  const checkRes = await request({ hostname: "localhost", port: 3000, path: `/api/check-stock?productId=${targetId}`, method: "GET" });
  console.log(` -> Check stock response: count=${checkRes.data.count}, inStock=${checkRes.data.inStock}`);
  if (checkRes.data.count !== 25 || !checkRes.data.inStock) throw new Error("Check stock count mismatch!");

  // Step 4: Verify /api/admin/products
  console.log("\n4. Checking /api/admin/products...");
  const adminRes = await request({
    hostname: "localhost",
    port: 3000,
    path: "/api/admin/products",
    method: "GET",
    headers: { "x-admin-password": "123" }
  });
  const gtaAdmin = adminRes.data.allProducts.find((p) => p.id === targetId);
  console.log(` -> Admin product: inStock=${gtaAdmin?.inStock}, stockCount=${gtaAdmin?.stockCount}`);
  if (gtaAdmin?.stockCount !== 25 || !gtaAdmin?.inStock) throw new Error("Admin product count mismatch!");

  // Step 5: Mark out of stock
  console.log("\n5. Marking product out of stock...");
  const oosRes = await request(
    {
      hostname: "localhost",
      port: 3000,
      path: "/api/admin/products",
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        "x-admin-password": "123",
      },
    },
    {
      action: "edit",
      id: targetId,
      name: "Grand Theft Auto V: Premium Edition Key (PC)",
      stockCount: 0,
      inStock: false,
    }
  );
  console.log("PUT status:", oosRes.status, "success:", oosRes.data.success);

  // Step 6: Verify out of stock everywhere
  const oosCheck = await request({ hostname: "localhost", port: 3000, path: `/api/check-stock?productId=${targetId}`, method: "GET" });
  console.log(` -> Check stock response: inStock=${oosCheck.data.inStock}, count=${oosCheck.data.count}`);
  if (oosCheck.data.inStock !== false || oosCheck.data.count !== 0) throw new Error("OOS check failed!");

  console.log("\n🎉 ALL E2E STOCK UPDATE & VERIFICATION TESTS PASSED SUCCESSFULLY!");
}

runTest().catch((e) => {
  console.error("❌ Test failed:", e);
  process.exit(1);
});
