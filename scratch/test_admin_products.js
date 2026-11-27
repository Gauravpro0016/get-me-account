const http = require("http");

const options = {
  hostname: "localhost",
  port: 3000,
  path: "/api/admin/products",
  method: "GET",
  headers: {
    "x-admin-password": "123"
  }
};

http.get(options, (res) => {
  let data = "";
  res.on("data", (chunk) => { data += chunk; });
  res.on("end", () => {
    const json = JSON.parse(data);
    console.log("Total admin products:", json.allProducts?.length);
    for (const p of json.allProducts || []) {
      const activeUnits = (p.inventory && p.inventory.length > 0 ? p.inventory.filter((i) => !i.claimedAt).length : p.stockCount) ?? 0;
      console.log(` - ${p.id} (${p.name}): stockCount=${p.stockCount}, inStock=${p.inStock}, activeUnits=${activeUnits}, invCount=${p.inventory?.length || 0}`);
    }
  });
}).on("error", console.error);
