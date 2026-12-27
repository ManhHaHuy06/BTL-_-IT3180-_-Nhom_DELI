const PRODUCT_IMAGE_BY_SKU = {
  "COCA-330ML-24": "/images/products/coca-cola-24.png",
  "DAU-GOI-650": "/images/products/dau-goi-650g.png",
  "GAO-ST25-5KG": "/images/products/gao-st25-5kg.png",
  "GIAY-VE-SINH-10": "/images/products/giay-ve-sinh-10.png",
  "KEM-DANH-RANG": "/images/products/kem-danh-rang-180g.png",
  "MI-HAOHAO-30": "/images/products/mi-hao-hao-30.png",
  "NUOC-RUA-CHEN": "/images/products/nuoc-rua-chen-750ml.png",
  "NUOC-SUOI-500": "/images/products/nuoc-suoi-500ml.png"
};

const PRODUCT_IMAGE_BY_KEYWORD = [
  { keywords: ["coca", "cola"], src: "/images/products/coca-cola-24.png" },
  { keywords: ["dau goi"], src: "/images/products/dau-goi-650g.png" },
  { keywords: ["gao st25", "st25"], src: "/images/products/gao-st25-5kg.png" },
  { keywords: ["giay ve sinh"], src: "/images/products/giay-ve-sinh-10.png" },
  { keywords: ["kem danh rang"], src: "/images/products/kem-danh-rang-180g.png" },
  { keywords: ["hao hao", "mi hao hao"], src: "/images/products/mi-hao-hao-30.png" },
  { keywords: ["nuoc rua chen"], src: "/images/products/nuoc-rua-chen-750ml.png" },
  { keywords: ["nuoc suoi"], src: "/images/products/nuoc-suoi-500ml.png" }
];

function normalizeText(value = "") {
  return String(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();
}

export function getMappedProductImage(product) {
  if (!product) return null;

  const skuKey = String(product.sku || "").trim().toUpperCase();
  if (skuKey && PRODUCT_IMAGE_BY_SKU[skuKey]) {
    return PRODUCT_IMAGE_BY_SKU[skuKey];
  }

  const normalizedName = normalizeText(product.product_name);
  if (normalizedName) {
    for (const entry of PRODUCT_IMAGE_BY_KEYWORD) {
      if (entry.keywords.some(kw => normalizedName.includes(kw))) {
        return entry.src;
      }
    }
  }

  return null;
}

export function getProductImageCandidates(product) {
  if (!product) return [];
  const candidates = [];

  const directUrl = String(product.image_url || "").trim();
  if (directUrl) {
    candidates.push(directUrl);
  }

  const mappedUrl = getMappedProductImage(product);
  if (mappedUrl && !candidates.includes(mappedUrl)) {
    candidates.push(mappedUrl);
  }

  return candidates;
}
