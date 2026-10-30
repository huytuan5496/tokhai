import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import XLSX from "xlsx";
import Decimal from "decimal.js";
import { totals } from "../shared/model.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const cacheVersion = 4;
const resolveLocalPath = (value) => {
  const text = String(value || "").trim();
  if (!text) return "";
  return path.isAbsolute(text) ? text : path.join(root, text);
};
const tariffPath = () => resolveLocalPath(process.env.TARIFF_XLSX_PATH);
const cacheFile = () =>
  resolveLocalPath(process.env.TARIFF_CACHE_FILE) ||
  path.join(root, "data", "tariff-cache.json");

const clean = (value) => String(value ?? "").replace(/\s+/g, " ").trim();
const validHs = (value) => /^\d{8}$/.test(String(value || "").trim());
const stripHs = (value) => {
  const digits = String(value ?? "").replace(/\D/g, "");
  return digits.length === 8 ? digits : "";
};
const parseRate = (value) => {
  const text = clean(value);
  if (!text || text === "-" || text === "*") return null;
  const match = text.match(/\d+(?:[,.]\d+)?/);
  return match ? Number(match[0].replace(",", ".")) : null;
};
const parseRateOptions = (value) => {
  const text = clean(value);
  if (!text || text === "-" || text === "*") return [];
  return [
    ...new Set(
      [...text.matchAll(/\d+(?:[,.]\d+)?/g)]
        .map((match) => Number(match[0].replace(",", ".")))
        .filter((rate) => Number.isFinite(rate)),
    ),
  ];
};
const chooseRate = (value, { preferHighest = false } = {}) => {
  const options = parseRateOptions(value);
  if (!options.length) return null;
  return preferHighest ? Math.max(...options) : options[0];
};
const normalize = (value) =>
  clean(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const stopwords = new Set([
  "the",
  "and",
  "for",
  "with",
  "other",
  "loai",
  "khac",
  "hang",
  "hoa",
  "cac",
  "cua",
  "cho",
  "bang",
  "chiec",
  "unit",
]);
const tokens = (value) =>
  new Set(
    normalize(value)
      .split(" ")
      .flatMap((token) => {
        if (token.endsWith("ies") && token.length > 4)
          return [token, `${token.slice(0, -3)}y`];
        if (token.endsWith("s") && token.length > 4) return [token, token.slice(0, -1)];
        return [token];
      })
      .filter((token) => token.length >= 3 && !stopwords.has(token)),
  );
const primaryItemText = (item) =>
  [item?.code, item?.model, item?.primaryDescription || item?.description]
    .filter(Boolean)
    .join(" ");
const supplementalItemText = (item) =>
  String(item?.supplementalDescription || "").trim();
const itemText = (item) =>
  [primaryItemText(item), supplementalItemText(item)].filter(Boolean).join(" ");
const hasAny = (text, patterns) => patterns.some((pattern) => pattern.test(text));

const supplementalInfluence = (value) => {
  const text = normalize(value);
  if (!text) return 0;
  const critical =
    /(model|vat lieu|chat lieu|plastic|nhua|steel|thep|aluminum|nhom|wood|go|rubber|cao su|glass|thuy tinh|dien ap|voltage|kv|\d+v|cong suat|power|kw|watt|dung tich|capacity|lit|liter|lam lanh|cooling|refrigerat|khuay|tron|mix|inverter|nghich luu|ban dan|semiconductor|igbt|mosfet|cach dien|insulat|dau noi|connector|mes|fifo|tu dong|automatic)/.test(text);
  if (critical) return 0.5;
  const accessoryOnly =
    /^(?:co |kem )?(?:banh xe|wheel|wheels|khung|frame|chan de|stand|tay cam|handle|mau \w+|color \w+)(?:\s+.*)?$/.test(text);
  if (accessoryOnly) return 0.08;
  return 0.22;
};

export function analyzePrincipalFunction(item, options = {}) {
  const sourceText = normalize(itemText(item));
  const hintText = normalize((options.queryTexts || []).join(" "));
  const text = sourceText;
  const features = [];

  const add = (name, label) => {
    if (!features.some((entry) => entry.name === name))
      features.push({ name, label });
  };

  const writingBoard = /\b(bang trang|whiteboard|white board|writing board|drawing board|dry erase board|dry-erase board)\b/.test(text);
  const inverter = /\b(inverter|nghich luu|bien doi dien|bo bien doi|static converter|power converter)\b/.test(text);
  const semiconductor = /\b(semiconductor|transistor|tranzito|ban dan|igbt|mosfet|diode|diot)\b/.test(text);
  const electricalWire = /\b(day dien|cap dien|day dan dien|electrical wire|electric wire|insulated wire|insulated cable)\b/.test(text);
  const solderPaste = /\b(kem han|solder paste|soldering paste|smt paste|smt solder)\b/.test(text);
  const storage = /\b(luu tru|bao quan|storage|store|cabinet|tu luu|tu bao quan)\b/.test(text);
  const cooling = /\b(lam lanh|giu lanh|refrigerat|cooling|cooler|chiller|cold storage|temperature control)\b/.test(text);
  const warming = /\b(hoi nhiet|ra dong|gia nhiet|warming|warm up|thaw|thawing|tempering)\b/.test(text);
  const mixing = /\b(khuay|tron|mixing|mixer|stir|stirring|agitat|homogen)\b/.test(text);
  const dispensing = /\b(cap phat|cap lieu|phan phoi|dispens|feeding|issue material|material issue)\b/.test(text);
  const automation = /\b(thong minh|tu dong|smart|automatic|automated|intelligent)\b/.test(text);
  const traceability = /\b(fifo|mes|traceability|truy xuat|quan ly vong doi|lifecycle|barcode|qr)\b/.test(text);
  const smt = /\b(smt|surface mount|day chuyen smt|printed circuit|pcb|pcba)\b/.test(text);
  const electrical = /\b(ac\s*\d|\d+v|\d+(?:\.\d+)?kw|dien ap|cong suat|electric|electrically|hoat dong bang dien|chay dien|dung dien)\b/.test(text);

  // Các ngưỡng kỹ thuật trong biểu thuế là điều kiện phân nhóm, không phải chỉ là từ khóa.
  // Gi��� quan hệ "trên/không quá" thay vì chỉ lấy con số 1000, vì "trên 1000 V"
  // nếu chỉ parse số sẽ bị hiểu nhầm thành đúng 1000 V.
  const wireSpecialType = electricalWire
    ? (
        /\b(cap dong truc|day dan dong truc|coaxial|coax)\b/.test(text)
          ? "coaxial"
          : /\b(cap soi quang|soi quang|fiber optic|optical fiber)\b/.test(text)
            ? "optical"
            : /\b(bo day danh lua|wiring harness|ignition wiring|ignition set)\b/.test(text)
              ? "vehicle-harness"
              : /\b(day quan|winding wire|magnet wire)\b/.test(text)
                ? "winding-wire"
                : ""
      )
    : "";
  const explicitOver1000 = electricalWire && (
    /\b(tren|hon|lon hon|vuot|above|over|greater than)\s*(?:1000\s*v|1\s*kv)\b/.test(text) ||
    /\b(?:1000\s*v|1\s*kv)\s*(?:tro len|upwards?)\b/.test(text)
  );
  const explicitAtMost1000 = electricalWire && (
    /\b(khong qua|khong vuot qua|toi da|den|up to|not exceeding|at most)\s*(?:1000\s*v|1\s*kv)\b/.test(text)
  );
  const voltageMatches = electricalWire
    ? [...text.matchAll(/\b(\d+(?:[.,]\d+)?)\s*(kv|v)\b/g)]
    : [];
  const voltageValues = voltageMatches
    .map((match) => {
      const value = Number(String(match[1]).replace(",", "."));
      return match[2] === "kv" ? value * 1000 : value;
    })
    .filter(Number.isFinite);
  const maxWireVoltage = voltageValues.length ? Math.max(...voltageValues) : null;
  const wireVoltageClass = !electricalWire
    ? ""
    : explicitOver1000 || (maxWireVoltage != null && maxWireVoltage > 1000)
      ? "over-1000"
      : explicitAtMost1000 || maxWireVoltage != null
        ? "at-most-1000"
        : "";
  const connectorState = !electricalWire
    ? null
    : /\b(khong|chua)\s+(?:gan|lap|co)?\s*(?:voi\s+)?dau noi\b|\bwithout connector\b/.test(text)
      ? false
      : /\b(?:co|da)\s+(?:gan|lap)?\s*(?:voi\s+)?dau noi\b|\bwith connector\b|\bconnector fitted\b/.test(text)
        ? true
        : null;

  if (writingBoard) add("writing-board", "bảng có bề mặt dùng để viết/vẽ");
  if (inverter) add("power-conversion", "nghịch lưu / biến đổi điện");
  if (semiconductor) add("semiconductor", "linh kiện bán dẫn");
  if (electricalWire) add("electrical-wire", "dây/cáp điện");
  if (solderPaste) add("solder-paste", "kem hàn / solder paste");
  if (storage) add("storage", "lưu trữ / bảo quản");
  if (cooling) add("cooling", "làm lạnh / kiểm soát nhiệt độ");
  if (warming) add("warming", "hồi nhiệt / gia nhiệt");
  if (mixing) add("mixing", "khuấy / trộn");
  if (dispensing) add("dispensing", "cấp phát vật liệu");
  if (automation) add("automation", "tự động / thông minh");
  if (traceability) add("traceability", "FIFO/MES/truy xuất");
  if (smt) add("smt", "dùng trong SMT/PCB");
  if (electrical) add("electrical", "hoạt động bằng điện");

  const processFunctions = [cooling, warming, mixing, dispensing].filter(Boolean).length;
  const managementFunctions = [automation, traceability].filter(Boolean).length;
  const industrialMaterialSystem = solderPaste && (storage || automation || smt);
  const multifunction =
    industrialMaterialSystem &&
    (processFunctions >= 2 || (processFunctions >= 1 && managementFunctions >= 1));

  const headingHypotheses = [];
  const pushHeading = (heading, strength, reason, condition = "") => {
    if (!headingHypotheses.some((entry) => entry.heading === heading))
      headingHypotheses.push({ heading, strength, reason, condition });
  };

  if (writingBoard) {
    pushHeading(
      "9610",
      "strong",
      "Tên hàng nhận diện trực tiếp là bảng/whiteboard có bề mặt dùng để viết hoặc vẽ; cần xét nhóm 96.10.",
      "Bánh xe, khung hoặc chân đế chỉ là thuộc tính phụ nếu không làm thay đổi bản chất bảng dùng để viết/vẽ.",
    );
  }
  if (inverter) {
    pushHeading(
      "8504",
      "strong",
      "Mô tả trực tiếp chức năng biến đổi điện/nghịch lưu; cần xét nhóm máy biến áp, bộ biến đổi tĩnh và cuộn cảm.",
      "Cần xác định loại bộ biến đổi, công suất và ứng dụng để chọn phân nhóm 8 số.",
    );
  }
  if (semiconductor) {
    pushHeading(
      "8541",
      "strong",
      "Mô tả trực tiếp linh kiện bán dẫn; cần xét nhóm thiết bị bán dẫn.",
      "Cần xác định loại linh kiện (diode/transistor/IGBT/MOSFET...) và thông số liên quan.",
    );
  }
  if (electricalWire) {
    pushHeading(
      "8544",
      "strong",
      "Mô tả trực tiếp dây/cáp dẫn điện; cần xét nhóm dây, cáp và vật dẫn điện đã cách điện.",
      wireVoltageClass === "over-1000" && !wireSpecialType
        ? "Đã xác định điện áp trên 1.000 V; trong nhóm 85.44 phải ưu tiên nhánh 8544.60 rồi mới tách mã 8 số theo cấu tạo/vật liệu."
        : wireVoltageClass === "at-most-1000" && !wireSpecialType
          ? "Đã xác định điện áp không quá 1.000 V; cần xét đầu nối để phân biệt 8544.42 và 8544.49."
          : "Cần xác định có cách điện, đầu nối, điện áp và cấu tạo để chọn phân nhóm.",
    );
  }

  if (industrialMaterialSystem) {
    pushHeading(
      "8479",
      multifunction ? "strong" : "medium",
      multifunction
        ? "Thiết bị công nghiệp cho kem hàn có nhiều chức năng độc lập/tích hợp; cần xét nhóm máy có chức năng riêng biệt nếu không có nhóm mô tả cụ thể hơn."
        : "Thiết bị chuyên dụng quản lý/bảo quản kem hàn trong sản xuất; hình dạng 'tủ' không tự quyết định phân loại.",
      "Chỉ dùng khi không có nhóm khác mô tả cụ thể hơn chức năng chính.",
    );
  }
  if (mixing) {
    pushHeading(
      "847982",
      industrialMaterialSystem ? (multifunction ? "medium" : "strong") : "strong",
      "Có chức năng khuấy/trộn; cần xét nhánh máy trộn/khuấy nếu đây là chức năng chính.",
      "Chỉ phù hợp nếu khuấy/trộn là chức năng chính của máy.",
    );
  }
  if (cooling || (storage && solderPaste)) {
    pushHeading(
      "8418",
      cooling ? "medium" : "weak",
      cooling
        ? "Có chức năng làm lạnh/bảo quản nhiệt độ nên cần đối chiếu nhóm thiết bị làm lạnh."
        : "Tên hàng có yếu tố lưu trữ nhưng chưa đủ chứng minh bản thân máy tạo lạnh; chỉ xem 8418 là giả thuyết cần kiểm tra.",
      "Cần xác nhận thiết bị có hệ thống làm lạnh và làm lạnh là chức năng chính.",
    );
  }

  const missingFacts = [];
  if (industrialMaterialSystem && !cooling)
    missingFacts.push("Thiết bị có tạo lạnh chủ động hay chỉ là tủ quản lý/lưu trữ?");
  if (industrialMaterialSystem && !warming)
    missingFacts.push("Có chức năng hồi nhiệt/gia nhiệt kem hàn không?");
  if (industrialMaterialSystem && !mixing)
    missingFacts.push("Có chức năng khuấy/trộn kem hàn không?");
  if (industrialMaterialSystem && !dispensing)
    missingFacts.push("Có chức năng cấp phát/nhận trả vật liệu tự động không?");
  if (industrialMaterialSystem && !traceability)
    missingFacts.push("Có FIFO/MES/truy xuất vòng đời vật liệu không?");
  if (inverter)
    missingFacts.push("Loại bộ biến đổi/nghịch lưu cụ thể, công suất và điện áp vào/ra là gì?");
  if (semiconductor)
    missingFacts.push("Loại linh kiện bán dẫn cụ thể và thông số/cấu tạo chính là gì?");
  if (electricalWire) {
    if (wireSpecialType) {
      missingFacts.push("Cần xác nhận cấu tạo/vật liệu và thông số kỹ thuật của loại dây/cáp chuyên biệt để chọn mã 8 số.");
    } else if (wireVoltageClass === "over-1000") {
      missingFacts.push("Đã xác định nhánh điện áp trên 1.000 V; cần vật liệu/lớp cách điện, cấu tạo lõi và kích thước liên quan để chọn mã 8544.60.xx.");
    } else if (wireVoltageClass === "at-most-1000") {
      missingFacts.push(
        connectorState == null
          ? "Điện áp không quá 1.000 V; cần xác định có lắp đầu nối điện hay không và vật liệu/lớp cách điện."
          : "Cần vật liệu/lớp cách điện và cấu tạo để chọn mã 8 số trong nhánh điện áp không quá 1.000 V.",
      );
    } else {
      missingFacts.push("Dây/cáp có cách điện không, có đầu nối không và điện áp định mức là bao nhiêu?");
    }
  }

  return {
    text,
    sourceText,
    hintText,
    domain:
      industrialMaterialSystem
        ? "solder-paste-management"
        : writingBoard
          ? "writing-board"
          : inverter
            ? "power-conversion"
          : semiconductor
            ? "semiconductor"
            : electricalWire
              ? "electrical-wire"
              : cooling
                ? "refrigeration"
                : mixing
                  ? "mixing-machine"
                  : "",
    features,
    processFunctions,
    managementFunctions,
    multifunction,
    headingHypotheses,
    missingFacts,
    electricalWireConstraints: electricalWire ? {
      voltageClass: wireVoltageClass,
      maxVoltage: maxWireVoltage,
      connectorState,
      specialType: wireSpecialType,
    } : null,
  };
}

const preferredPrefixes = (text) => {
  const normalized = normalize(text);
  const prefixes = [];
  const mentionsRubber = /\b(cao su|rubber)\b/.test(normalized);
  const mentionsPlastic = /\b(nhua|plastic|plastics)\b/.test(normalized);

  // Tôn trọng gợi ý nhóm/chương 4 chữ số do planner sinh ra.
  for (const match of normalized.matchAll(/\b(\d{4})\b/g))
    prefixes.push(match[1]);

  if (hasAny(normalized, [/\b(inverter|nghich luu|bien doi dien|bo bien doi)\b/]))
    prefixes.push("8504");
  if (hasAny(normalized, [/\b(semiconductor|transistor|tranzito|ban dan)\b/]))
    prefixes.push("8541");
  if (hasAny(normalized, [/\b(day dien|cap dien|day dan dien|electrical wire|electric wire|insulated wire|insulated cable)\b/]))
    prefixes.push("8544");
  if (mentionsRubber) prefixes.push("40");
  if (mentionsPlastic) prefixes.push("39");
  return [...new Set(prefixes)];
};

const normalizeRetrievalScore = (value) => {
  const raw = Math.max(0, Number(value) || 0);
  return Number((1 - Math.exp(-raw)).toFixed(3));
};

const materialPenalty = (query, hsCode) => {
  const text = normalize(query);
  if (hsCode.startsWith("40") && !/\b(cao su|rubber)\b/.test(text)) return 0.45;
  if (hsCode.startsWith("39") && !/\b(nhua|plastic|plastics)\b/.test(text)) return 0.3;
  return 0;
};

const principalFunctionAdjustment = (item, queryTexts, entry, precomputedProfile = null) => {
  const profile = precomputedProfile || analyzePrincipalFunction(item, { queryTexts });
  if (!profile.domain) return { adjustment: 0, profile, reasons: [] };

  const code = String(entry.hsCode || "");
  const desc = normalize([
    entry.descriptionVi,
    entry.descriptionEn,
    entry.displayDescriptionVi,
    entry.displayDescriptionEn,
    entry.searchText,
  ].filter(Boolean).join(" "));

  const has = (name) => profile.features.some((entry) => entry.name === name);
  const electrical = has("electrical");
  const cooling = has("cooling");
  const mixing = has("mixing");

  let adjustment = 0;
  const reasons = [];

  if (profile.domain !== "solder-paste-management") {
    const hypothesis = (profile.headingHypotheses || [])
      .find((entry) => code.startsWith(entry.heading));
    if (hypothesis) {
      adjustment += hypothesis.strength === "strong" ? 0.38 : hypothesis.strength === "medium" ? 0.22 : 0.1;
      reasons.push(`Phù hợp giả thuyết chức năng chính ${hypothesis.heading}: ${hypothesis.reason}`);
    }

    // Sau khi đã vào đúng heading, tiếp tục phân biệt theo chức năng con thay vì
    // coi mọi mã 8 số trong cùng heading là tương đương.
    if (profile.domain === "writing-board") {
      const schoolSlate = /\b(slate|school slate|bang da phien|truong hoc)\b/.test(profile.text);
      if (code === "96100090" && !schoolSlate) {
        adjustment += 0.7;
        reasons.push("Bảng trắng/whiteboard thông thường không phải bảng đá phiến dùng trong trường học; ưu tiên nhánh 'loại khác' 96100090.");
      }
      if (code === "96100010" && !schoolSlate) {
        adjustment -= 0.35;
        reasons.push("Giảm ưu tiên 96100010 vì mô tả không phải bảng đá phiến dùng trong trường học.");
      }
    }

    if (profile.domain === "power-conversion") {
      if (code === "85044040") {
        adjustment += 0.58;
        reasons.push("Mô tả nêu trực tiếp bộ nghịch lưu/inverter; ưu tiên phân nhóm 8504.40 dành cho bộ nghịch lưu.");
      } else if (code.startsWith("850440")) {
        adjustment += 0.08;
      } else if (code.startsWith("8504")) {
        adjustment -= 0.34;
        reasons.push("Cùng nhóm 85.04 nhưng mô tả không phải nhánh bộ biến đổi tĩnh/nghịch lưu.");
      }
    }

    if (profile.domain === "semiconductor") {
      const transistor = /\b(transistor|tranzito|igbt|mosfet)\b/.test(profile.text);
      const powerDevice = /\b(igbt|mosfet|power transistor|cong suat)\b/.test(profile.text);
      if (transistor && code.startsWith("85412")) {
        adjustment += 0.42;
        reasons.push("Mô tả là transistor/IGBT/MOSFET; ưu tiên nhánh transistor 8541.2.");
        if (powerDevice && code === "85412900") {
          adjustment += 0.18;
          reasons.push("Có dấu hiệu transistor công suất; đưa 85412900 lên để so sánh khi chưa có căn cứ mức tiêu tán dưới 1 W.");
        }
      } else if (transistor && code.startsWith("8541")) {
        adjustment -= 0.28;
        reasons.push("Mặt hàng được mô tả là transistor; giảm ưu tiên các nhánh diode/thyristor/LED khác.");
      }
    }

    if (profile.domain === "electrical-wire") {
      const constraints = profile.electricalWireConstraints || {};
      const genericVoltageBranch = !constraints.specialType;
      if (genericVoltageBranch && constraints.voltageClass === "over-1000") {
        if (code.startsWith("854460")) {
          adjustment += 1.05;
          reasons.push("Điều kiện phân nhóm cứng: mô tả nêu điện áp trên 1.000 V, nên trong nhóm 85.44 ưu tiên 8544.60.");
        } else if (code.startsWith("8544")) {
          adjustment -= 1.6;
          reasons.push("Loại trừ theo ngưỡng kỹ thuật: mã này không thuộc nhánh 8544.60 dành cho dây dẫn điện trên 1.000 V.");
        }
      } else if (genericVoltageBranch && constraints.voltageClass === "at-most-1000") {
        if (code.startsWith("854460")) {
          adjustment -= 1.6;
          reasons.push("Loại trừ theo ngưỡng kỹ thuật: điện áp không quá 1.000 V không thuộc nhánh 8544.60.");
        } else if (code.startsWith("854442")) {
          adjustment += constraints.connectorState === true ? 0.85 : constraints.connectorState === false ? -1.1 : 0.28;
          reasons.push(
            constraints.connectorState === true
              ? "Điện áp không quá 1.000 V và đã lắp đầu nối; ưu tiên nhánh 8544.42."
              : constraints.connectorState === false
                ? "Không có đầu nối nên giảm mạnh nhánh 8544.42."
                : "Điện áp không quá 1.000 V; 8544.42 là nhánh cần so sánh nếu có đầu nối.",
          );
        } else if (code.startsWith("854449")) {
          adjustment += constraints.connectorState === false ? 0.85 : constraints.connectorState === true ? -1.1 : 0.28;
          reasons.push(
            constraints.connectorState === false
              ? "Điện áp không quá 1.000 V và không có đầu nối; ưu tiên nhánh 8544.49."
              : constraints.connectorState === true
                ? "Đã có đầu nối nên giảm mạnh nhánh 8544.49."
                : "Điện áp không quá 1.000 V; 8544.49 là nhánh cần so sánh nếu không có đầu nối.",
          );
        }
      }
    }

    if (profile.domain === "mixing-machine") {
      if (electrical && code === "84798210") {
        adjustment += 0.32;
        reasons.push("Máy khuấy/trộn có dấu hiệu hoạt động bằng điện; ưu tiên 84798210.");
      }
      if (electrical && code === "84798220") {
        adjustment -= 0.55;
        reasons.push("Loại trừ: 84798220 dành cho loại không hoạt động bằng điện.");
      }
    }

    if (profile.domain === "refrigeration") {
      const beverage = /\b(beverage|do uong|nuoc giai khat)\b/.test(profile.text);
      if (beverage && code === "84186910") {
        adjustment += 0.5;
        reasons.push("Mô tả trực tiếp thiết bị làm lạnh đồ uống; ưu tiên 84186910.");
      }
    }
  }

  if (profile.domain === "solder-paste-management") {
    // 84.79 is only a heading hypothesis, not a blanket bonus for every line under 84.79.
    // Prefer the residual electrically-operated branch, and only consider the mixing branch
    // when mixing is actually stated in the user's description/catalogue.
    if (code === "84798969") {
      adjustment += profile.multifunction ? 0.72 : 0.52;
      reasons.push(
        profile.multifunction
          ? "Phù hợp giả thuyết máy công nghiệp đa chức năng có chức năng riêng biệt; xét nhánh 8479.89 loại khác, hoạt động bằng điện."
          : "Thiết bị chuyên dụng quản lý kem hàn không được mô tả cụ thể ở nhóm khác; cần xét nhánh 8479.89 loại khác, hoạt động bằng điện.",
      );
    } else if (code.startsWith("847982")) {
      if (mixing) {
        adjustment += profile.multifunction ? 0.28 : 0.48;
        reasons.push("Có chức năng khuấy/trộn được nêu trực tiếp; xét 8479.82 nếu đây là chức năng chính.");
      } else {
        adjustment -= 0.28;
        reasons.push("Không có bằng chứng trực tiếp về khuấy/trộn; không ưu tiên nhánh 8479.82 chỉ từ suy đoán retrieval.");
      }
    } else if (code.startsWith("8479")) {
      // Penalize clearly different named subfunctions and parts; do not flood the top list
      // merely because the heading starts with 8479.
      if (
        code.startsWith("847990") ||
        code.startsWith("847910") ||
        code.startsWith("847920") ||
        code.startsWith("847930") ||
        code.startsWith("847940") ||
        code.startsWith("847950") ||
        code.startsWith("847981")
      ) {
        adjustment -= 0.38;
        reasons.push("Nhánh 84.79 này mô tả chức năng chuyên biệt khác hoặc bộ phận; không được ưu tiên chỉ vì cùng nhóm 84.79.");
      } else {
        adjustment += 0.08;
      }
    }

  }

  // Electrical evidence can exclude the explicitly non-electrical variants.
  if (electrical && (code === "84798220" || code === "84798970")) {
    adjustment -= 0.7;
    reasons.push("Loại trừ mạnh: mô tả hàng có điện áp/công suất nhưng mã này dành cho loại không hoạt động bằng điện.");
  }

  // 84.18 là heading cạnh tranh đặc thù của case thiết bị quản lý kem hàn.
  if (profile.domain === "solder-paste-management" && code.startsWith("8418")) {
    adjustment += cooling ? 0.24 : -0.22;
    reasons.push(
      cooling
        ? "Có bằng chứng trực tiếp về làm lạnh/kiểm soát nhiệt độ; 84.18 là giả thuyết cạnh tranh cần so sánh chức năng chính."
        : "Chưa có bằng chứng thiết bị tạo lạnh chủ động; không ưu tiên 84.18 chỉ vì tên thương mại có chữ tủ/lưu trữ.",
    );
  }

  // Strongly reject specific tariff descriptions that are semantically incompatible.
  if (
    code === "84186910" &&
    /beverage|do uong/.test(desc) &&
    !/\b(beverage|do uong|nuoc giai khat)\b/.test(profile.text)
  ) {
    adjustment -= 0.72;
    reasons.push("Loại trừ mạnh: mã này mô tả thiết bị làm lạnh đồ uống.");
  }

  if (
    code.startsWith("841810") &&
    /display|show case|trung bay|quay hang|tu bay hang/.test(desc) &&
    !/\b(display|show case|trung bay|quay hang|tu bay hang)\b/.test(profile.text)
  ) {
    adjustment -= 0.62;
    reasons.push("Loại trừ mạnh: mã này mô tả quầy/tủ trưng bày có làm lạnh.");
  }

  return { adjustment, profile, reasons };
};

const semanticBoost = (query, entryText) => {
  const text = normalize(query);
  let boost = 0;
  if (/\b(inverter|nghich luu)\b/.test(text) && /\b(inverter|nghich luu)\b/.test(entryText))
    boost += 0.6;
  if (/\b(semiconductor|transistor|tranzito|ban dan)\b/.test(text) && /\b(semiconductor|transistor|tranzito|ban dan)\b/.test(entryText))
    boost += 0.35;
  if (/\b(day dien|cap dien|electrical wire|electric wire|cable)\b/.test(text) && /\b(day dan dien|day dien|cap|cable)\b/.test(entryText))
    boost += 0.25;
  return boost;
};
const stripDashes = (value) => clean(value).replace(/^[-–—\s]+/, "").trim();
const isOtherDescription = (value) =>
  /^(?:loại\s+khác|other|others)$/i.test(stripDashes(value));
const buildDisplayDescription = (description, context, language = "vi") => {
  const current = stripDashes(description);
  if (!current) return "";
  if (!isOtherDescription(current)) return description;
  const parent = [...context]
    .reverse()
    .map((line) => stripDashes(line))
    .find((line) => line && !isOtherDescription(line) && !/^\d{4,8}\b/.test(line));
  if (!parent) return description;
  return language === "en"
    ? `${description} of ${parent}`
    : `${description} của ${parent}`;
};
const likelyVietnamese = (value) =>
  /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/i.test(value) ||
  /\b(loại|bằng|dùng|nắp|nút|túi|bình|chai|ống|suốt|chỉ|sợi|hàng|khác|nhựa|plastic)\b/i.test(value);
const contextFromSearchText = (searchText, description) => {
  const current = stripDashes(description);
  const parts = String(searchText || "")
    .split(/\s+-+\s+/)
    .map((part) => stripDashes(part).replace(/:$/, "").trim())
    .filter(Boolean)
    .filter((part) => !isOtherDescription(part))
    .filter((part) => stripDashes(part) !== current)
    .filter((part) => likelyVietnamese(part));
  return [...new Set(parts)].slice(-2);
};

const tariffScheduleColumns = [
  { index: 10, type: "import" },
  { index: 13, type: "import" },
  { index: 16, type: "vat" },
  { index: 19, type: "import-special" },
  { index: 22, type: "import-special" },
  { index: 25, type: "import-special" },
  { index: 28, type: "import-special" },
  { index: 31, type: "import-special" },
  { index: 34, type: "import-special" },
  { index: 37, type: "import-special" },
  { index: 40, type: "import-special" },
  { index: 43, type: "import-special" },
  { index: 46, type: "import-special" },
  { index: 49, type: "import-special" },
  { index: 52, type: "import-special" },
  { index: 55, type: "import-special" },
  { index: 58, type: "import-special" },
  { index: 61, type: "import-special" },
  { index: 64, type: "import-special" },
  { index: 67, type: "import-special" },
  { index: 70, type: "import-special" },
  { index: 73, type: "import-special" },
  { index: 84, type: "excise" },
  { index: 87, type: "export" },
  { index: 90, type: "export-special" },
  { index: 93, type: "export-special" },
  { index: 96, type: "export-special" },
  { index: 99, type: "environment" },
];

const buildTariffSchedules = (rows, row) =>
  tariffScheduleColumns
    .map(({ index, type }) => {
      const name = clean(rows?.[2]?.[index]);
      const code = clean(rows?.[4]?.[index]);
      const rawRate = clean(row?.[index]);
      if (!name || !rawRate) return null;
      return {
        code,
        name,
        type,
        rate: chooseRate(row[index]),
        rawRate,
      };
    })
    .filter(Boolean);

function parseBt2026(rows) {
  const entries = [];
  const contextVi = [];
  const contextEn = [];
  for (const row of rows) {
    const hsCode = stripHs(row[5]);
    const descriptionVi = clean(row[6]);
    const descriptionEn = clean(row[7]);
    const displayDescriptionVi = buildDisplayDescription(descriptionVi, contextVi, "vi");
    const displayDescriptionEn = buildDisplayDescription(descriptionEn, contextEn, "en");
    const line = clean([descriptionVi, descriptionEn].filter(Boolean).join(" "));
    if (line) {
      if (descriptionVi) contextVi.push(descriptionVi);
      if (descriptionEn) contextEn.push(descriptionEn);
      if (contextVi.length > 16) contextVi.shift();
      if (contextEn.length > 16) contextEn.shift();
    }
    if (!hsCode) continue;
    entries.push({
      hsCode,
      descriptionVi,
      descriptionEn,
      displayDescriptionVi,
      displayDescriptionEn,
      searchText: [...contextVi, ...contextEn, descriptionVi, descriptionEn].join(" "),
      unit: clean(row[8]),
      tariffSchedules: buildTariffSchedules(rows, row),
      importTariffCode: clean(rows?.[4]?.[13] || "2") || "2",
      importTariffName: clean(rows?.[2]?.[13] || "NK ưu đãi") || "NK ưu đãi",
      importRate: chooseRate(row[13]),
      vatTariffCode: clean(rows?.[4]?.[16] || "3") || "3",
      vatTariffName: clean(rows?.[2]?.[16] || "VAT") || "VAT",
      vatRate: chooseRate(row[16], { preferHighest: true }),
      vatRateRaw: clean(row[16]),
      vatRateOptions: parseRateOptions(row[16]),
      exportTariffCode: clean(rows?.[4]?.[87] || "29") || "29",
      exportTariffName: clean(rows?.[2]?.[87] || "XK") || "XK",
      exportRate: chooseRate(row[87]),
      source: "BT2026",
    });
  }
  return entries;
}

function parseExportRates(rows) {
  const rates = new Map();
  for (const row of rows) {
    const hsCode = stripHs(row[5] || row[6] || row[1] || row[4]);
    if (!hsCode) continue;
    const rate = chooseRate(row[8]);
    if (rate !== null) rates.set(hsCode, rate);
  }
  return rates;
}

let explanatoryNotesCache = null;
export async function loadExplanatoryNotes() {
  if (explanatoryNotesCache) return explanatoryNotesCache;
  const notesPath = path.join(root, "data", "hs-explanatory-notes.json");
  try {
    const raw = await fs.readFile(notesPath, "utf8");
    explanatoryNotesCache = JSON.parse(raw);
    return explanatoryNotesCache;
  } catch {
    return { headings: {} };
  }
}

function hydrate(entries, notes = null) {
  const headingAnalysis = new Map();
  for (const entry of entries) {
    const h4 = entry.hsCode ? entry.hsCode.slice(0, 4) : "";
    if (!h4) continue;
    if (!headingAnalysis.has(h4)) {
      headingAnalysis.set(h4, {
        totalItems: 0,
        senItems: [],
        vatRates: new Set(),
      });
    }
    const info = headingAnalysis.get(h4);
    info.totalItems++;
    if (entry.descriptionVi?.includes("(SEN)") || entry.searchText?.includes("(SEN)")) {
      info.senItems.push({
        hsCode: entry.hsCode,
        descriptionVi: entry.descriptionVi,
      });
    }
    if (entry.vatRateOptions?.length) {
      entry.vatRateOptions.forEach((r) => info.vatRates.add(r));
    } else if (entry.vatRate != null) {
      info.vatRates.add(entry.vatRate);
    }
  }

  const enriched = [];
  let lastVi = "";
  let lastEn = "";
  const headings = notes?.headings || {};
  for (const entry of entries) {
    const next = { ...entry };
    const h4 = next.hsCode ? next.hsCode.slice(0, 4) : "";
    const note = headings[h4];
    if (note) {
      const analysis = headingAnalysis.get(h4) || { totalItems: 0, senItems: [], vatRates: new Set() };
      next.explanatoryNote = {
        heading: note.heading,
        headingCode: note.headingCode,
        chapter: note.chapter,
        title: note.title,
        page: note.page,
        sourceFile: note.sourceFile,
        officialDispatch: note.officialDispatch,
        vatReference: note.vatReference,
        vatNote: note.vatNote,
        excerpt: note.excerpt,
        sources: note.sources || [],
        subheadings: note.subheadings || {},
        totalItemsInHeading: analysis.totalItems,
        senCount: analysis.senItems.length,
        senItems: analysis.senItems.slice(0, 20),
        vatRatesInHeading: [...analysis.vatRates].sort((a, b) => a - b),
      };
      if (note.title && !next.searchText.includes(note.title)) {
        const snippet = note.excerpt ? note.excerpt.slice(0, 500) : "";
        next.searchText = `${next.searchText} ${note.title} ${snippet}`;
      }
    }
    if (!next.displayDescriptionVi) {
      const context = contextFromSearchText(next.searchText, next.descriptionVi);
      next.displayDescriptionVi =
        isOtherDescription(next.descriptionVi) && context.length
          ? `${next.descriptionVi} trong nhóm ${context.join("; ")}`
          : buildDisplayDescription(next.descriptionVi, lastVi ? [lastVi] : [], "vi");
    }
    if (!next.displayDescriptionEn)
      next.displayDescriptionEn = buildDisplayDescription(next.descriptionEn, lastEn ? [lastEn] : [], "en");

    // BT2026 expresses the parent "Other, electrically operated" on a row without HS code.
    // Keep the parent meaning visible for this residual line instead of inheriting an unrelated
    // earlier textual context.
    if (next.hsCode === "84798969") {
      next.displayDescriptionVi = "- - - - Loại khác (thuộc nhánh 8479.89, loại hoạt động bằng điện)";
      next.displayDescriptionEn = "- - - - Other (within 8479.89, electrically operated)";
    }
    if (next.descriptionVi && !isOtherDescription(next.descriptionVi)) lastVi = next.descriptionVi;
    if (next.descriptionEn && !isOtherDescription(next.descriptionEn)) lastEn = next.descriptionEn;
    enriched.push(next);
  }
  return {
    entries: enriched,
    byHs: new Map(enriched.map((entry) => [entry.hsCode, entry])),
  };
}

async function readCache(sourcePath, stat) {
  try {
    const data = JSON.parse(await fs.readFile(cacheFile(), "utf8"));
    if (
      data.version === cacheVersion &&
      data.sourcePath === sourcePath &&
      data.sourceMtimeMs === stat.mtimeMs &&
      data.sourceSize === stat.size &&
      Array.isArray(data.entries)
    ) {
      const notes = await loadExplanatoryNotes();
      return hydrate(data.entries, notes);
    }
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  return null;
}

async function readPortableCache() {
  try {
    const data = JSON.parse(await fs.readFile(cacheFile(), "utf8"));
    if (data.version === cacheVersion && Array.isArray(data.entries)) {
      const notes = await loadExplanatoryNotes();
      return hydrate(data.entries, notes);
    }
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  return null;
}

async function writeCache(sourcePath, stat, entries) {
  const target = cacheFile();
  await fs.mkdir(path.dirname(target), { recursive: true });
  const data = {
    version: cacheVersion,
    sourcePath,
    sourceMtimeMs: stat.mtimeMs,
    sourceSize: stat.size,
    updatedAt: new Date().toISOString(),
    entries,
  };
  await fs.writeFile(target + ".tmp", JSON.stringify(data), "utf8");
  await fs.rename(target + ".tmp", target);
}

let memoryCache;
export async function loadTariff() {
  const sourcePath = tariffPath();
  if (!sourcePath) {
    const cached = await readPortableCache();
    if (cached) return { available: true, sourcePath: cacheFile(), ...cached };
    return { available: false, sourcePath: cacheFile(), entries: [], byHs: new Map() };
  }
  let stat;
  try {
    stat = await fs.stat(sourcePath);
  } catch (error) {
    if (error.code === "ENOENT") {
      const cached = await readPortableCache();
      if (cached) return { available: true, sourcePath: cacheFile(), ...cached };
      return { available: false, sourcePath, entries: [], byHs: new Map() };
    }
    throw error;
  }
  if (
    memoryCache?.sourcePath === sourcePath &&
    memoryCache?.mtimeMs === stat.mtimeMs &&
    memoryCache?.size === stat.size
  )
    return { available: true, sourcePath, ...memoryCache.data };

  const cached = await readCache(sourcePath, stat);
  if (cached) {
    memoryCache = { sourcePath, mtimeMs: stat.mtimeMs, size: stat.size, data: cached };
    return { available: true, sourcePath, ...cached };
  }

  const book = XLSX.read(await fs.readFile(sourcePath), { cellDates: false });
  const btRows = XLSX.utils.sheet_to_json(book.Sheets.BT2026, {
    header: 1,
    defval: "",
    blankrows: false,
    raw: false,
  });
  const entries = parseBt2026(btRows);
  if (book.Sheets.XK) {
    const xkRows = XLSX.utils.sheet_to_json(book.Sheets.XK, {
      header: 1,
      defval: "",
      blankrows: false,
      raw: false,
    });
    const exportRates = parseExportRates(xkRows);
    entries.forEach((entry) => {
      if (exportRates.has(entry.hsCode)) entry.exportRate = exportRates.get(entry.hsCode);
    });
  }
  await writeCache(sourcePath, stat, entries);
  const notes = await loadExplanatoryNotes();
  const data = hydrate(entries, notes);
  memoryCache = { sourcePath, mtimeMs: stat.mtimeMs, size: stat.size, data };
  return { available: true, sourcePath, ...data };
}

export function findTariffMatches(item, tariff, limit = 5, options = {}) {
  const primaryText = primaryItemText(item);
  const supplementalText = supplementalItemText(item);
  const hintTexts = (options.queryTexts || []).filter(Boolean);
  const structuredInput = Boolean(
    String(item?.primaryDescription || "").trim() ||
    String(item?.supplementalDescription || "").trim()
  );
  const queryTexts = [primaryText, supplementalText, ...hintTexts].filter(Boolean);
  const queryText = queryTexts.join(" ");
  const queryTokens = new Set(queryTexts.flatMap((text) => [...tokens(text)]));
  const primaryTokens = tokens(primaryText);
  const supplementalTokens = tokens(supplementalText);
  const hintTokens = new Set(hintTexts.flatMap((text) => [...tokens(text)]));
  const detailInfluence = supplementalInfluence(supplementalText);
  const profile = analyzePrincipalFunction(item, { queryTexts: options.queryTexts || [] });
  const observedPrefixes = preferredPrefixes(primaryText).filter((prefix) => prefix.length >= 4);
  const hintPrefixes = preferredPrefixes(hintTexts.join(" ")).filter((prefix) => prefix.length >= 4);
  const principalPrefixStrength = new Map(
    (profile.headingHypotheses || []).map((entry) => [entry.heading, entry.strength]),
  );
  if (!queryTokens.size) return [];
  return tariff.entries
    .map((entry) => {
      const shortTokens = tokens([entry.descriptionVi, entry.descriptionEn].filter(Boolean).join(" "));
      const contextTokens = tokens(entry.searchText);
      const lexical = (pool) => {
        if (!pool.size) return 0;
        const shortOverlap = [...pool].filter((token) => shortTokens.has(token)).length;
        const contextOverlap = [...pool].filter((token) => contextTokens.has(token)).length;
        return (shortOverlap / pool.size) * 0.75 + (contextOverlap / pool.size) * 0.25;
      };
      let score;
      if (structuredInput) {
        const primaryLexical = lexical(primaryTokens);
        const supplementalLexical = lexical(supplementalTokens);
        const hintLexical = lexical(hintTokens);
        score =
          primaryLexical * 0.9 +
          supplementalLexical * detailInfluence +
          hintLexical * 0.14;
      } else {
        score = lexical(queryTokens);
      }
      const entryText = normalize(entry.searchText);
      const normalizedPrimary = normalize(primaryText);
      const normalizedSupplemental = normalize(supplementalText);
      if (
        normalizedPrimary &&
        normalizedPrimary.length >= 8 &&
        entryText.includes(normalizedPrimary)
      ) score += structuredInput ? 0.32 : 0.25;
      else if (!structuredInput && queryTexts.some((queryText) => {
        const query = normalize(queryText);
        return query && entryText.includes(query);
      })) score += 0.25;
      if (
        structuredInput &&
        normalizedSupplemental &&
        normalizedSupplemental.length >= 8 &&
        entryText.includes(normalizedSupplemental)
      ) score += 0.08 * Math.max(0.2, detailInfluence);
      if (item.model && entryText.includes(normalize(item.model))) score += 0.2;

      // Prefixes extracted from the user's own words are useful but must not hard-exclude
      // other chapters; planner-generated heading hints are softer still.
      if (observedPrefixes.some((prefix) => entry.hsCode.startsWith(prefix))) score += 0.2;
      if (hintPrefixes.some((prefix) => entry.hsCode.startsWith(prefix))) score += 0.08;

      const principalHeading = [...principalPrefixStrength.entries()]
        .find(([prefix]) => entry.hsCode.startsWith(prefix));
      if (principalHeading) {
        const [, strength] = principalHeading;
        score += strength === "strong" ? 0.22 : strength === "medium" ? 0.14 : 0.06;
      }

      score += semanticBoost(queryText, entryText);
      score -= materialPenalty(queryText, entry.hsCode);
      const prePrincipalScore = normalizeRetrievalScore(score);

      const principal = principalFunctionAdjustment(
        item,
        options.queryTexts || [],
        entry,
        profile,
      );
      score += principal.adjustment;

      const principalFit = principal.adjustment >= 0.45
        ? "strong"
        : principal.adjustment >= 0.15
          ? "supporting"
          : principal.adjustment <= -0.4
            ? "conflict"
            : "neutral";

      return {
        ...entry,
        score: normalizeRetrievalScore(score),
        principalFit,
        prePrincipalScore,
        principalAdjustment: Number(principal.adjustment.toFixed(3)),
        principalReasons: principal.reasons,
        retrievalOnly:
          principal.adjustment > 0 &&
          prePrincipalScore < 0.55,
        principalProfile: {
          domain: profile.domain,
          multifunction: profile.multifunction,
          features: profile.features,
          headingHypotheses: profile.headingHypotheses,
          missingFacts: profile.missingFacts,
        },
      };
    })
    .filter((entry) => entry.score >= (options.minScore ?? 0.15))
    .sort((a, b) => b.score - a.score || a.hsCode.localeCompare(b.hsCode))
    .slice(0, limit);
}

function tariffRateForType(entry, type) {
  if (type === "export") return entry.exportRate ?? 0;
  return entry.importRate;
}

function fillTaxValues(draft, item, entry, overwrite = false) {
  const rate = tariffRateForType(entry, draft.type);
  if (rate === null || rate === undefined) return false;
  const shouldFillExportRate =
    overwrite || item.exportTaxRate === null || item.exportTaxRate === "";
  if (shouldFillExportRate)
    item.exportTaxRate = rate;
  if (entry.vatRate !== null && entry.vatRate !== undefined && (overwrite || item.vatTaxRate === null || item.vatTaxRate === ""))
    item.vatTaxRate = entry.vatRate;
  const sum = new Decimal(
    draft.items.reduce((total, current) => total + Number(current.amount || 0), 0),
  );
  if (!sum.gt(0) || !(Number(item.amount) > 0)) return true;
  const t = totals(draft);
  const baseForeign = new Decimal(t.customs ?? sum.toNumber())
    .mul(Number(item.amount))
    .div(sum);
  const exchangeRate = Number(draft.header.exchangeRate || 0);
  if (!(exchangeRate > 0)) return true;
  const taxableAmount = baseForeign.mul(exchangeRate).toDecimalPlaces(0);
  item.taxableAmount = taxableAmount.toNumber();
  item.taxableUnitPrice =
    Number(item.quantity) > 0
      ? taxableAmount.div(Number(item.quantity)).toDecimalPlaces(6).toNumber()
      : null;
  item.exportTaxAmount = taxableAmount.mul(rate).div(100).toDecimalPlaces(0).toNumber();
  const vatRate = Number(item.vatTaxRate);
  if (vatRate >= 0) {
    item.vatTaxAmount = taxableAmount.mul(vatRate).div(100).toDecimalPlaces(0).toNumber();
  }
  return true;
}

export async function applyTariffHsAndTaxes(draft, { overwrite = false, fillMissingHs = true } = {}) {
  const tariff = await loadTariff();
  if (!tariff.available || !draft.items?.length) return { draft, matches: [], taxes: [] };
  const matches = [];
  const taxes = [];
  draft.items.forEach((item, index) => {
    let entry = validHs(item.hsCode) ? tariff.byHs.get(item.hsCode) : null;
    if (!entry && fillMissingHs) {
      const [match] = findTariffMatches(item, tariff, 1);
      if (match?.score >= 0.62 && !match.retrievalOnly && match.principalFit !== "conflict") {
        entry = match;
        item.hsCode = match.hsCode;
        item.reviewed = false;
        item.hsReason = `Tìm trong biểu thuế: mặt hàng gần với mã ${match.hsCode} - ${match.displayDescriptionVi || match.descriptionVi || match.displayDescriptionEn || match.descriptionEn}. Khớp ${Math.round(match.score * 100)}%, cần soát lại trước khi khai.`;
        matches.push({ itemIndex: index, hsCode: match.hsCode, score: match.score, source: match.source });
      }
    }
    if (!entry) return;
    if (fillTaxValues(draft, item, entry, overwrite)) {
      taxes.push({
        itemIndex: index,
        hsCode: entry.hsCode,
        rate: tariffRateForType(entry, draft.type),
        vatRate: entry.vatRate,
        vatRateRaw: entry.vatRateRaw || "",
        vatRateOptions: entry.vatRateOptions || [],
      });
    }
  });
  if (matches.length)
    draft.warnings.push(
      `Đã gợi ý ${matches.length} mã HS từ biểu thuế; cần kiểm tra mô tả hàng trước khi khai.`,
    );
  if (taxes.length && !Number(draft.header.exchangeRate || 0))
    draft.warnings.push(
      "Đã lấy được thuế suất từ biểu thuế nhưng chưa tính tiền thuế vì thiếu tỷ giá khai báo.",
    );
  const multiVat = taxes.filter((tax) => (tax.vatRateOptions || []).length > 1);
  if (multiVat.length)
    draft.warnings.push(
      `Có ${multiVat.length} dòng có VAT nhiều mức (${[...new Set(multiVat.map((tax) => tax.vatRateRaw).filter(Boolean))].join(", ")}); app tạm chọn mức cao nhất để tránh thiếu thuế, cần soát điều kiện giảm VAT trước khi khai.`,
    );
  return { draft, matches, taxes };
}

export async function tariffContextForDraft(draft, limitPerItem = 12, searchHints = {}) {
  const tariff = await loadTariff();
  if (!tariff.available || !draft.items?.length) return [];
  return draft.items
    .flatMap((item, index) => {
      const hints = searchHints[index] || {};
      const queryTexts = [
        ...(hints.queries || []),
        ...(hints.keywords || []),
        ...(hints.synonyms || []),
        ...(hints.chapterHints || []),
        ...(hints.principalFunctions || []),
        ...(hints.competingHeadings || []),
        ...(hints.missingFacts || []),
      ];
      const hintSummary = [
        ...(hints.queries || []),
        ...(hints.keywords || []),
        ...(hints.synonyms || []),
      ]
        .map((value) => clean(value))
        .filter(Boolean)
        .slice(0, 5);
      const chapterSummary = [
        ...(hints.chapterHints || []),
        ...(hints.competingHeadings || []),
      ]
        .map((value) => clean(value))
        .filter(Boolean)
        .slice(0, 5);
      const reasonFor = (match) => [
        hintSummary.length
          ? `AI lập truy vấn/từ khóa: ${hintSummary.join("; ")}.`
          : `Đối chiếu tên hàng "${clean(item.description || item.code || item.model)}" với mô tả biểu thuế.`,
        chapterSummary.length ? `Gợi ý nhóm/chương: ${chapterSummary.join("; ")}.` : "",
        ...(match.principalReasons || []).map((reason) => `Phân tích chức năng chính: ${reason}`),
        `Mô tả biểu thuế gần nhất: ${match.displayDescriptionVi || match.descriptionVi || match.displayDescriptionEn || match.descriptionEn || match.hsCode}.`,
        `Điểm xếp hạng retrieval ${Math.round((match.score || 0) * 100)}%.`,
        match.retrievalOnly ? "Ứng viên này được mở rộng để AI so sánh, không được tự động điền chỉ từ điểm retrieval." : "",
        "Cần soát lại vật liệu, cấu tạo, chức năng chính và chú giải biểu thuế trước khi dùng.",
      ].filter(Boolean).join(" ");
      const principal = analyzePrincipalFunction(item);
      const pool = findTariffMatches(item, tariff, Math.max(limitPerItem * 4, 40), {
        queryTexts,
        minScore: 0.05,
      });

      const selected = [];
      const seen = new Set();
      const add = (match) => {
        if (!match || seen.has(match.hsCode) || selected.length >= limitPerItem) return;
        seen.add(match.hsCode);
        selected.push(match);
      };

      // 1) Strong/supporting principal-function candidates first.
      pool
        .filter((match) => ["strong", "supporting"].includes(match.principalFit))
        .forEach(add);

      // 2) Preserve competition between deterministic heading hypotheses.
      // Keep up to two candidates from each competing heading so the AI can compare
      // principal function instead of seeing only one preselected chapter.
      for (const hypothesis of principal.headingHypotheses || []) {
        pool
          .filter((match) => String(match.hsCode || "").startsWith(hypothesis.heading))
          .slice(0, 2)
          .forEach(add);
      }

      // 3) Nếu đã có heading chức năng mạnh, ưu tiên lấp chỗ trống trong chính heading đó.
      // Với ngưỡng kỹ thuật cứng (ví dụ >1.000 V), không kéo candidate lexical ngoài
      // nhánh hợp lệ vào chỉ để đủ số lượng hiển thị.
      const strongHeadings = (principal.headingHypotheses || [])
        .filter((hypothesis) => hypothesis.strength === "strong")
        .map((hypothesis) => String(hypothesis.heading || ""))
        .filter(Boolean);
      if (selected.length < limitPerItem && strongHeadings.length) {
        pool
          .filter((match) =>
            match.principalFit !== "conflict" &&
            strongHeadings.some((heading) => String(match.hsCode || "").startsWith(heading)),
          )
          .forEach(add);
      }
      const hardTechnicalConstraint = Boolean(
        principal.electricalWireConstraints?.voltageClass ||
        principal.electricalWireConstraints?.connectorState !== null &&
        principal.electricalWireConstraints?.connectorState !== undefined
      );
      if (!hardTechnicalConstraint) {
        pool.forEach(add);
      }
      const matches = selected.slice(0, limitPerItem);

      return matches.map((match) => ({
        itemIndex: index,
        itemCode: item.code || "",
        itemDescription: item.description || "",
        itemModel: item.model || "",
        hsCode: match.hsCode,
        descriptionVi: match.descriptionVi || "",
        descriptionEn: match.descriptionEn || "",
        displayDescriptionVi: match.displayDescriptionVi || match.descriptionVi || "",
        displayDescriptionEn: match.displayDescriptionEn || match.descriptionEn || "",
        unit: match.unit || "",
        importRate: match.importRate,
        exportRate: match.exportRate,
        vatRate: match.vatRate,
        vatRateRaw: match.vatRateRaw || "",
        vatRateOptions: match.vatRateOptions || [],
        score: match.score,
        prePrincipalScore: match.prePrincipalScore,
        principalFit: match.principalFit,
        principalAdjustment: match.principalAdjustment,
        principalReasons: match.principalReasons || [],
        principalProfile: match.principalProfile || null,
        retrievalOnly: Boolean(match.retrievalOnly),
        matchReason: reasonFor(match),
        source: match.source,
      }));
    })
    .slice(0, 300);
}

export async function enrichTariffItem(draft, index) {
  const result = await applyTariffHsAndTaxes(
    {
      ...draft,
      items: draft.items.map((item) => ({ ...item })),
      warnings: [...(draft.warnings || [])],
    },
    { overwrite: true },
  );
  return {
    item: result.draft.items[index],
    matches: result.matches.filter((match) => match.itemIndex === index),
    taxes: result.taxes.filter((tax) => tax.itemIndex === index),
    warnings: result.draft.warnings.slice((draft.warnings || []).length),
  };
}
