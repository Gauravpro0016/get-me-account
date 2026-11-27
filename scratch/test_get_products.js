const http = require("http");

http.get("http://localhost:3000/api/products", (res) => {
  let data = "";
  res.on("data", (chunk) => { data += chunk; });
  res.on("end", () => {
    const json = JSON.parse(data);
    console.log("Total products:", json.products.length);
    for (const p of json.products) {
      if (p.inStock || p.stockCount > 0) {
        console.log(`[IN STOCK] ${p.id} (${p.name}): count=${p.stockCount}, inStock=${p.inStock}`);
      } else {
        console.log(`[OUT OF STOCK] ${p.id}: count=${p.stockCount}, inStock=${p.inStock}`);
      }
    }
  });
}).on("error", console.error);
