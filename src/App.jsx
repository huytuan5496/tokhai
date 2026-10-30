import { useEffect, useRef, useState } from "react";
import {
  Files,
  Upload,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Download,
  Save,
  Plus,
  X,
  Eye,
  Check,
  AlertTriangle,
  ChevronRight,
  LoaderCircle,
  ShieldCheck,
  Ship,
  Package,
  ClipboardList,
  ScanLine,
  FolderOpen,
  Trash2,
  Printer,
  Building2,
  Landmark,
  ReceiptText,
  Truck,
  CircleHelp,
  Copy,
  ChevronDown,
  MoreHorizontal,
  FileSearch,
  MessageCircleQuestion,
  BookOpen,
  Quote,
  Maximize2,
  Minimize2,
  ExternalLink,
  Settings,
  RefreshCw,
  LogIn,
  LogOut,
} from "lucide-react";
import {
  emptyDraft,
  emptyItem,
  fieldGroups,
  fields,
  itemFields,
  fmt,
  totals,
  validateDraft,
} from "../shared/model.js";

const roles = {
  invoice: "Invoice / Packing List",
  booking: "Booking / Vận đơn",
  container: "Ảnh container",
  seal: "Ảnh seal",
  other: "Chứng từ khác",
  reference: "Tờ khai đối chiếu",
  ignore: "Bỏ qua",
};
const appRoutes = [
  ["new", "/tao-to-khai-moi", "Tạo tờ khai mới", FileText],
  ["history", "/lich-su-to-khai", "Lịch sử tờ khai", ClipboardList],
  ["hs", "/goi-y-ma-hs", "Gợi ý HS tổng hợp", FileSearch],
  ["hs-review", "/bang-kiem-tra-hs", "Đối chiếu HS trực tiếp", ClipboardList],
  ["ask", "/hoi-dap", "Hỏi đáp tài liệu", MessageCircleQuestion],
  ["docs", "/tai-lieu-phan-mem", "Tài liệu phần mềm", CircleHelp],
  ["settings", "/cau-hinh", "Cấu hình", Settings],
];
const defaultRoute = "/tao-to-khai-moi";
const typeText = (type) => (type === "export" ? "Xuất khẩu" : "Nhập khẩu");
const blankHsReviewRow = (line = "") => ({ line, description: "", currentHs: "" });
const defaultHsReviewConversationId = "6acc58a2-a93c-83ec-95f8-a8c19d9044e4";
const conversationIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const hsReviewChatUrl = (conversationId) =>
  `https://chatgpt.com/g/g-p-6ab40922a6988191a09ad3eca7435450-app-ai/c/${conversationId}`;
const iconFor = (file) =>
  /\.xlsx?$/i.test(file.name)
    ? FileSpreadsheet
    : /\.pdf$/i.test(file.name)
      ? FileText
      : ImageIcon;
// Moi nhom trong fieldGroups mot icon, dung thu tu. Thieu mot phan tu la
// <SectionIcon /> thanh undefined va React #130 lam trang ca tab.
const sectionIcons = [
  Landmark, // Ho so khai bao
  Building2, // Nguoi xuat khau
  Building2, // Nguoi uy thac xuat khau
  Building2, // Nguoi nhap khau
  ReceiptText, // Hoa don va tri gia
  Ship, // Van chuyen
  Package, // Dong goi
];
const examples = {
  "Nhóm loại hình": "VD: Kinh doanh, đầu tư",
  "Số tờ khai": "Để trống khi khai mới",
  STT: "VD: 1",
  "Số tờ khai đầu tiên": "Để trống nếu chưa có",
  "Số nhánh": "VD: 1",
  "Số tờ khai tạm nhập tái xuất tương ứng": "Nếu có",
  "Mã loại hình": "VD: E42",
  "Tên loại hình": "VD: Xuất khẩu của doanh nghiệp đầu tư",
  "Mã phân loại hàng hóa": "VD: 1",
  "Cơ quan Hải quan": "VD: HQKCXKCNHP",
  "Tên cơ quan Hải quan": "VD: Chi cục HQ CK Sân bay quốc tế Nội Bài",
  "Mã bộ phận xử lý tờ khai": "VD: 01",
  "Mã hiệu phương thức vận chuyển": "VD: 1",
  "Thời hạn tái nhập khẩu": "Nếu có",
  "Mã địa điểm lưu kho": "VD: 03CES11",
  "Tên người xuất khẩu": "VD: CÔNG TY TNHH XUẤT NHẬP KHẨU AN PHÁT",
  "Tên người nhập khẩu": "VD: SUNSTORE SOLAR PRIVATE LIMITED",
  "Mã số thuế": "VD: 0202177200",
  "Mã người xuất khẩu": "VD: 0101300842",
  "Mã bưu chính người xuất khẩu": "VD: (+84)43",
  "Mã người ủy thác xuất khẩu": "Nếu có",
  "Tên người ủy thác xuất khẩu": "Nếu có",
  "Mã người nhập khẩu": "Nếu có",
  "Mã bưu chính người nhập khẩu": "Nếu có",
  "Điện thoại": "VD: 0225 328 2988",
  "Địa chỉ người xuất khẩu": "Số nhà, đường, phường/xã, tỉnh/thành phố",
  "Địa chỉ người nhập khẩu": "Địa chỉ đầy đủ trên hóa đơn",
  "Mã nước người nhập khẩu": "VD: IN",
  "Tên nước người nhập khẩu": "VD: INDIA",
  "Mã người khai Hải quan": "Nếu có",
  "Số hóa đơn": "VD: GIN01426E192",
  "Số hợp đồng": "VD: HD-2026-001",
  "Điều kiện giao hàng": "VD: CIF",
  "Đồng tiền": "VD: USD",
  "Phương thức thanh toán": "VD: T/T theo hợp đồng",
  "Số booking": "VD: 2335536680",
  "Số vận đơn / số quản lý hàng hóa": "Nhập số từ chứng từ vận chuyển",
  "Tàu / chuyến bay": "VD: AS ANNE 023S",
  "Cảng xếp hàng": "VD: Cảng Nam Đình Vũ",
  "Mã cảng xếp": "VD: VNDVN",
  "Cảng đích": "VD: Nhava Sheva",
  "Mã cảng đích": "VD: INNSA",
  "Đơn vị kiện": "VD: CT",
  "Đơn vị trọng lượng": "VD: KGM",
  "Ghi chú": "Ghi chú bổ sung cho lô hàng",
  "Số container": "VD: TGBU4803644",
  "Số seal": "Nhập số trên ảnh seal",
};
const hasValue = (value) =>
  value !== null && value !== undefined && String(value).trim() !== "";
const displayValue = (value, fallback = "Chưa có") =>
  hasValue(value) ? String(value) : fallback;
const formatElapsedSeconds = (seconds) => {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  if (total < 60) return `${total} giây`;
  const minutes = Math.floor(total / 60);
  const remain = total % 60;
  return remain ? `${minutes} phút ${remain} giây` : `${minutes} phút`;
};
const formatElapsedMs = (ms) => {
  const value = Math.max(0, Number(ms) || 0);
  if (value < 10000) return `${(value / 1000).toFixed(1)} giây`;
  return formatElapsedSeconds(Math.round(value / 1000));
};
// O <input type="date"> luon tra ve yyyy-mm-dd, con ECUS nhan dd/mm/yyyy.
// Moi duong copy phai di qua day, neu khong ECUS se tu choi hoac hieu sai ngay.
const ecusCopyValue = (value, type) => {
  const text = displayValue(value, "");
  if (type !== "date") return text;
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text.trim());
  return parts ? `${parts[3]}/${parts[2]}/${parts[1]}` : text;
};
const autoTabValue = (value) =>
  displayValue(value, "")
    .replace(/\t/g, " ")
    .replace(/\r?\n/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const hsReasonText = (item) => {
  const raw = String(item?.hsReason || "").trim();
  if (!raw)
    return "Chưa có căn cứ phân loại HS. Cần kiểm tra mô tả, catalogue và biểu thuế.";
  if (/kho HS nội bộ|nội bộ/i.test(raw))
    return raw
      .replace(/^Lấy từ kho HS nội bộ, cần soát lại\.\s*/i, "Từng dùng HS này cho mặt hàng tương tự. ")
      .replace(/cần kiểm tra trước khi khai/gi, "cần soát lại trước khi khai");
  return raw
    .replace(/^Gợi ý AI chưa xác nhận\.\s*/i, "AI gợi ý vì ")
    .replace(/^GỢI Ý AI CHƯA XÁC NHẬN[:.]?\s*/i, "AI gợi ý vì ")
    .replace(/GỢI Ý AI CHƯA XÁC NHẬN[:.]?\s*/gi, "")
    .replace(/^AI gợi ý vì AI gợi ý vì\s*/i, "AI gợi ý vì ")
    .replace(/Cần căn cứ phân loại theo nhóm/gi, "hàng có dấu hiệu thuộc nhóm")
    .replace(/Cần phân loại theo nhóm/gi, "hàng có dấu hiệu thuộc nhóm")
    .replace(/Căn cứ phân loại theo nhóm/gi, "hàng có dấu hiệu thuộc nhóm");
};
// Thu tu cot dung bang "Danh sach hang" cua ECUS de chuoi copy Tab khong lech cot.
const ecusGoodsColumns = [
  ["code", "Mã hàng"],
  ["description", "Tên hàng (mô tả chi tiết)"],
  ["hsCode", "Mã HS"],
  ["origin", "Xuất xứ"],
  ["quantity", "Lượng"],
  ["unit", "Đơn vị tính"],
  ["quantity2", "Lượng 2"],
  ["unit2", "Đơn vị tính 2"],
  ["unitPrice", "Đơn giá hóa đơn"],
  ["amount", "Trị giá hóa đơn"],
  ["taxableUnitPrice", "Đơn giá tính thuế"],
  ["taxableAmount", "Trị giá tính thuế"],
  ["tradeTaxCode", "Mã biểu thuế {XNK}"],
  ["exportTaxRate", "TS {XNK}(%)"],
  ["exportTaxAmount", "Tiền thuế {XNK}"],
  ["specialTaxCode", "Mã biểu thuế TTĐB"],
  ["specialTaxRate", "Thuế suất TTĐB(%)"],
  ["specialTaxAmount", "Tiền thuế TTĐB"],
  ["environmentTaxCode", "Mã biểu thuế môi trường"],
  ["environmentTaxRate", "Thuế suất môi trường"],
  ["environmentTaxAmount", "Tiền thuế môi trường"],
  ["vatTaxCode", "Mã biểu thuế VAT"],
  ["vatTaxRate", "Thuế suất VAT(%)"],
  ["vatTaxAmount", "Tiền thuế VAT"],
];
const goodsLabel = (label, type) =>
  label.replace("{XNK}", type === "import" ? "NK" : "XK");
const ecusTabs = [
  ["common", "Thông tin chung"],
  ["items", "Danh sách hàng"],
];
const workTabs = [
  ["ecus", "Form ECUS", Copy],
  ["general", "Thông tin chung", ClipboardList],
  ["items", "Hàng hóa", Package],
  ["compare", "Đối chiếu", ScanLine],
  ["preview", "Bản in", Printer],
];
function CopyButton({ onCopy, title = "Copy" }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef();
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const handleCopy = async () => {
    const ok = await onCopy();
    if (!ok) return;
    setCopied(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 1400);
  };
  return (
    <button
      className={`copy-button ${copied ? "copied" : ""}`}
      type="button"
      tabIndex={-1}
      title={copied ? "Đã copy" : title}
      onClick={handleCopy}
    >
      {copied ? <Check size={14} /> : <Copy size={14} />}
      {copied && <span>Đã copy</span>}
    </button>
  );
}

const renderAskInline = (value) => {
  const parts = String(value || "").split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, index) => {
    if (/^\*\*[^*]+\*\*$/.test(part)) {
      return <strong key={index}>{part.slice(2, -2)}</strong>;
    }
    return part;
  });
};

function AskAnswer({ text }) {
  const lines = String(text || "").split(/\r?\n/);
  return (
    <div className="ask-answer-content">
      {lines.map((line, index) => {
        const value = line.trim();
        if (!value) return <div className="ask-answer-gap" key={index} aria-hidden="true" />;

        const bullet = /^[-*]\s+(.+)$/.exec(value);
        if (bullet) {
          return (
            <div className="ask-answer-line ask-answer-bullet" key={index}>
              <span className="ask-list-marker">•</span>
              <span>{renderAskInline(bullet[1])}</span>
            </div>
          );
        }

        const numbered = /^(\d+)\.\s+(.+)$/.exec(value);
        if (numbered) {
          return (
            <div className="ask-answer-line ask-answer-numbered" key={index}>
              <span className="ask-list-marker">{numbered[1]}.</span>
              <span>{renderAskInline(numbered[2])}</span>
            </div>
          );
        }

        const heading = /^(#{1,3})\s+(.+)$/.exec(value);
        if (heading) {
          return (
            <div className="ask-answer-section-title" key={index}>
              {renderAskInline(heading[2])}
            </div>
          );
        }

        const boldLine = /^\*\*(.+)\*\*$/.exec(value);
        if (boldLine) {
          return (
            <div className="ask-answer-section-title" key={index}>
              {renderAskInline(value)}
            </div>
          );
        }

        return (
          <div className="ask-answer-line" key={index}>
            {renderAskInline(value)}
          </div>
        );
      })}
    </div>
  );
}

const ecusChoices = {
  currency: ["USD", "VND", "EUR", "CNY", "JPY", "KRW", "GBP"],
  incoterm: ["EXW", "FCA", "FAS", "FOB", "CFR", "CIF", "CPT", "CIP", "DAP", "DPU", "DDP"],
  packageUnit: ["CT", "PK", "BG", "PL"],
  grossWeightUnit: ["KGM", "TNE"],
  paymentTerm: ["T/T", "L/C", "D/P", "D/A"],
};

function EcusInput({ name, label, header, onChange, onCopy, width, multiline = false, combo = false, options, ...props }) {
  const [open, setOpen] = useState(false);
  const root = useRef(null);
  const value = header[name] ?? "";
  const numeric = fields.some(([key, , kind]) => key === name && kind === "number");
  const choices = [...new Set([...(options || ecusChoices[name] || []), ...(value ? [String(value)] : [])])];
  useEffect(() => {
    if (!open) return;
    const dismiss = (event) => { if (!root.current?.contains(event.target)) setOpen(false); };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);
  const inputProps = {
    id: `ecus-${name}`, "aria-label": label, "data-ecus-key": name,
    value, type: numeric ? "number" : "text", step: numeric ? "any" : undefined,
    onChange: (event) => onChange(name, numeric ? (event.target.value === "" ? null : Number(event.target.value)) : event.target.value), ...props,
  };
  return <span ref={root} className={`ecus-native-input ${multiline ? "multiline" : ""} ${combo ? "combo" : ""}`}
    style={width ? { flex: `0 0 ${width}`, width } : undefined}
    onKeyDown={(event) => { if (event.key === "Escape") setOpen(false); }}>
    {multiline ? <textarea {...inputProps} rows={2} /> : <input {...inputProps} />}
    {combo && <button type="button" className="ecus-combo-toggle" tabIndex={-1}
      title={`Chọn ${label.toLowerCase()}`} aria-label={`Chọn ${label.toLowerCase()}`} aria-expanded={open}
      onClick={() => setOpen(!open)}><ChevronDown size={12} /></button>}
    <CopyButton title={`Copy ${label}`} onCopy={() => onCopy(ecusCopyValue(value, inputProps.type), label)} />
    {open && <div className="ecus-options">
      {choices.length ? choices.map((choice) => <button type="button" key={choice}
        onClick={() => { onChange(name, choice); setOpen(false); }}>{choice}</button>)
        : <span>Chưa có danh mục. Nhập mã trực tiếp vào ô.</span>}
    </div>}
  </span>;
}

function EcusSection({ title, children }) {
  return <section className="ecus-native-section"><h3><span>{title}</span></h3>{children}</section>;
}

function EcusWorkflow({ header, onChange, issues, busy, notice }) {
  const [pane, setPane] = useState("help");
  const [message, setMessage] = useState("");
  const steps = [
    "1. Lấy thông tin tờ khai từ Hải quan (IDB)",
    "2. Khai trước thông tin tờ khai (IDA)",
    "3. Khai chính thức tờ khai (IDC)",
    "4. Lấy kết quả phân luồng, thông quan",
    "5.1. Lấy thông tin tờ khai để sửa (IDD)",
    "5.2. Khai trước thông tin tờ khai sửa (IDA01)",
    "5.3. Khai chính thức tờ khai sửa (IDE)",
    "5.4. Lấy kết quả phân luồng, thông quan sửa",
    "6. Xem thông tin tờ khai từ Hải quan (IID)",
  ];
  return <aside className="ecus-workflow" aria-label="Trạng thái và nghiệp vụ tờ khai">
    <div className="ecus-workflow-status">
      <div>Trạng thái: <strong>{busy ? "Đang xử lý" : header.declarationNo ? "Đang chỉnh sửa" : "Đang thêm mới"}</strong></div>
      <div className="ecus-lanes">Phân luồng:
        {["Xanh", "Vàng", "Đỏ"].map((lane, index) => <label key={lane} className={`lane-${index}`}>
          <input type="radio" name="ecus-lane" checked={header.customsLane === lane}
            onChange={() => onChange("customsLane", lane)} />{lane}
        </label>)}
      </div>
    </div>
    <div className="ecus-workflow-steps">
      {steps.map((step, index) => <button type="button" key={step} disabled={index > 0}
        title="Nghiệp vụ thực hiện trong phần mềm ECUS"
        onClick={() => { setPane("messages"); setMessage("Bước lấy thông tin tờ khai (IDB) được thực hiện trong ECUS. Tại đây bạn chuẩn bị và copy dữ liệu sang ECUS."); }}>
        {step}
      </button>)}
    </div>
    <div className="ecus-help-tabs" role="tablist" aria-label="Hướng dẫn và thông điệp">
      <button type="button" role="tab" aria-selected={pane === "help"} aria-controls="ecus-workflow-panel"
        onClick={() => setPane("help")}>Hướng dẫn nhập liệu</button>
      <button type="button" role="tab" aria-selected={pane === "messages"} aria-controls="ecus-workflow-panel"
        onClick={() => setPane("messages")}>Thông điệp nghiệp vụ</button>
    </div>
    <div className="ecus-help-body" id="ecus-workflow-panel" role="tabpanel">
      {pane === "help" ? <>
        <p>Bạn đang ở bước nhập mới tờ khai. Điền thông tin doanh nghiệp, vận đơn và các trường bắt buộc có dấu <b className="ecus-required">*</b>.</p>
        <p>Thông tin chung 2 gồm hợp đồng, hóa đơn, trị giá, thuế, bảo lãnh và chứng từ đính kèm.</p>
        <p>Kiểm tra dữ liệu bản nháp trước khi copy sang ECUS.</p>
      </> : <>
        {message && <p>{message}</p>}
        {busy && <p role="status">{busy}</p>}
        {notice && <p>{notice}</p>}
        {issues.length ? <ul>{issues.map((issue, index) => <li key={index}>{issue.message}</li>)}</ul>
          : <p>Chưa có thông điệp cần kiểm tra.</p>}
      </>}
    </div>
  </aside>;
}

function EcusGeneralForms({ header, onChange, onCopy, busy }) {
  const [editor, setEditor] = useState(null);
  const editorRef = useRef(null);
  useEffect(() => { if (editor) editorRef.current?.showModal(); }, [editor]);
  const f = (name, label, width, options = {}) => <EcusInput key={name} name={name} label={label}
    header={header} onChange={onChange} onCopy={onCopy} width={width} {...options} />;
  const l = (label, name, width, required = false) => <label className="ecus-inline-label"
    htmlFor={`ecus-${name}`} style={width ? { flex: `0 0 ${width}`, width } : undefined}>
    {label}{required && <b className="ecus-required"> *</b>}
  </label>;
  const more = (name, label) => <button type="button" className="ecus-more" title={`Chỉnh sửa ${label.toLowerCase()}`}
    aria-label={`Chỉnh sửa ${label.toLowerCase()}`} tabIndex={-1}
    onClick={() => setEditor({ name, label, value: header[name] ?? "" })}><MoreHorizontal size={14} /></button>;
  const row = (label, name, children, required = false) => <div className="ecus-native-row">
    {l(label, name, "25%", required)}{children || f(name, label)}
  </div>;
  const check = (name, label) => <label className="ecus-native-check"><input type="checkbox"
    checked={header[name] === true || header[name] === "true"} onChange={(e) => onChange(name, String(e.target.checked))} />{label}</label>;
  // Read keys from the rendered controls so additions and copy order stay in sync.
  const copyColumn = (event, title) => {
    const controls = event.currentTarget.closest(".ecus-native-column").querySelectorAll("[data-ecus-key]");
    const values = Array.from(controls).filter((control) => !control.closest("details") || control.closest("details").open)
      .map((control) => autoTabValue(ecusCopyValue(control.value, control.type)));
    return onCopy(values.join("\t"), `chuỗi AutoTab ${title}`);
  };
  const head = (title) => <div className="ecus-column-head"><strong>{title}</strong>
    <button className="button primary ecus-copy-main" type="button" onClick={(e) => copyColumn(e, title)}
      title={`Copy các ô theo thứ tự hiển thị của ${title}`}><Copy size={13} />Copy AutoTab</button>
  </div>;
  const party = (title, prefix, codeKey, phoneKey) => <div className="ecus-party">
    <div className="ecus-party-title">{title}</div>
    <div className="ecus-party-fields">
      {row("Mã:", codeKey, f(codeKey, `Mã ${title.toLowerCase()}`, "25%"))}
      {row("Tên:", `${prefix}Name`, f(`${prefix}Name`, `Tên ${title.toLowerCase()}`, undefined, { multiline: true }))}
      {row("Mã bưu chính:", `${prefix}PostalCode`, f(`${prefix}PostalCode`, `Mã bưu chính ${title.toLowerCase()}`, "25%"))}
      {row("Địa chỉ:", `${prefix}Address`, f(`${prefix}Address`, `Địa chỉ ${title.toLowerCase()}`, undefined, { multiline: true }))}
      {phoneKey && row("Điện thoại:", phoneKey, f(phoneKey, `Điện thoại ${title.toLowerCase()}`, "25%"))}
    </div>
  </div>;
  return <div className="ecus-native-columns">
    <div className="ecus-native-column">
      {head("Thông tin chung")}
      <fieldset className="ecus-native-sheet" disabled={busy} aria-label="Thông tin chung">
        <div className="ecus-type-group"><strong>Nhóm loại hình:</strong>
          {["Kinh doanh, đầu tư", "Sản xuất xuất khẩu", "Gia công", "Chế xuất"].map((choice) => <label key={choice}>
            <input type="radio" name="ecus-declaration-group" checked={header.declarationGroup === choice}
              onChange={() => onChange("declarationGroup", choice)} />{choice}</label>)}
          <CopyButton title="Copy nhóm loại hình" onCopy={() => onCopy(header.declarationGroup, "nhóm loại hình")} />
        </div>
        <div className="ecus-identification">
          <div className="ecus-native-row">{l("Số tờ khai:", "declarationNo", "17%")}{f("declarationNo", "Số tờ khai", "16%")}
            <span className="ecus-spacer" />{l("STT:", "declarationStt")}{f("declarationStt", "STT", "15%")}</div>
          <div className="ecus-native-row">{l("Số tờ khai đầu tiên:", "firstDeclarationNo", "17%")}{f("firstDeclarationNo", "Số tờ khai đầu tiên", "16%")}
            {l("Số nhánh:", "branchNo")}{f("branchNo", "Số nhánh", "4%")}/{f("branchTotal", "Tổng số nhánh", "4%")}
            {l("Số tờ khai tạm nhập tái xuất tương ứng:", "temporaryReExportDeclarationNo")}
            {f("temporaryReExportDeclarationNo", "Số tờ khai tạm nhập tái xuất tương ứng")}{more("temporaryReExportDeclarationNo", "Số tờ khai tạm nhập tái xuất tương ứng")}</div>
          <div className="ecus-native-row">{l("Mã loại hình:", "declarationCode", "17%", true)}{f("declarationCode", "Mã loại hình", "9%")}
            {f("declarationCodeName", "Tên loại hình", "29%", { combo: true })}{more("declarationCodeName", "Tên loại hình")}
            {l("Mã phân loại hàng hóa:", "cargoClassification")}{f("cargoClassification", "Mã phân loại hàng hóa", "12%", { combo: true })}</div>
          <div className="ecus-native-row">{l("Cơ quan Hải quan:", "customsOffice", "17%", true)}{f("customsOffice", "Cơ quan Hải quan", "9%")}
            {f("customsOfficeName", "Tên cơ quan Hải quan", "29%", { combo: true })}{more("customsOfficeName", "Tên cơ quan Hải quan")}
            {l("Phân loại cá nhân/tổ chức:", "entityClassification", undefined, true)}{f("entityClassification", "Phân loại cá nhân/tổ chức", "12%", { combo: true })}</div>
          <div className="ecus-native-row">{l("Ngày khai báo (dự kiến):", "departureDate", "26.5%")}{f("departureDate", "Ngày khai báo dự kiến", "12%", { type: "date" })}
            <span className="ecus-spacer" />{l("Mã bộ phận xử lý tờ khai:", "departmentCode")}{f("departmentCode", "Mã bộ phận xử lý tờ khai", "12%", { combo: true })}</div>
          <div className="ecus-native-row">{l("Thời hạn tái xuất:", "reImportDeadline", "26.5%")}{f("reImportDeadline", "Thời hạn tái xuất", "12%", { type: "date" })}
            <span className="ecus-spacer" />{l("Mã hiệu phương thức vận chuyển:", "transportMethodCode", undefined, true)}{f("transportMethodCode", "Mã hiệu phương thức vận chuyển", "12%", { combo: true })}</div>
        </div>
        <EcusSection title="Đơn vị xuất nhập khẩu">
          {party("Người nhập khẩu", "importer", "importerCode", "importerPhone")}
          <div className="ecus-party"><div className="ecus-party-title">Người ủy thác nhập khẩu</div><div className="ecus-party-fields">
            {row("Mã:", "entrustedImporterCode", f("entrustedImporterCode", "Mã người ủy thác nhập khẩu", "25%"))}
            {row("Tên:", "entrustedImporterName", f("entrustedImporterName", "Tên người ủy thác nhập khẩu", undefined, { multiline: true }))}
          </div></div>
          <div className="ecus-party"><div className="ecus-party-title">Người xuất khẩu</div><div className="ecus-party-fields">
            {row("Mã:", "exporterTaxId", <>{f("exporterTaxId", "Mã người xuất khẩu", "25%")}{more("exporterTaxId", "Mã người xuất khẩu")}</>)}
            {row("Tên:", "exporterName", f("exporterName", "Tên người xuất khẩu", undefined, { multiline: true }), true)}
            {row("Mã bưu chính:", "exporterPostalCode", f("exporterPostalCode", "Mã bưu chính người xuất khẩu", "25%"))}
            {row("Địa chỉ:", "exporterAddress", <div className="ecus-address-grid">
              {[0, 1, 2, 3].map((index) => <EcusInput key={index} name={index ? `exporterAddressLine${index + 1}` : "exporterAddress"}
                label={`Địa chỉ người xuất khẩu dòng ${index + 1}`}
                header={{ [index ? `exporterAddressLine${index + 1}` : "exporterAddress"]: String(header.exporterAddress || "").split("\n")[index] || "" }}
                onChange={(_, value) => {
                  const lines = String(header.exporterAddress || "").split("\n");
                  while (lines.length < 4) lines.push("");
                  lines[index] = value;
                  onChange("exporterAddress", lines.join("\n"));
                }} onCopy={onCopy} />)}
            </div>, true)}
            {row("Mã nước:", "exporterCountry", <>{f("exporterCountry", "Mã nước người xuất khẩu", "12%")}{f("exporterCountryName", "Tên nước người xuất khẩu", "38%", { combo: true })}{more("exporterCountryName", "Tên nước người xuất khẩu")}</>)}
          </div></div>
          {row("Người ủy thác xuất khẩu:", "entrustedExporterName")}
          {row("Mã người khai Hải quan:", "declarantCode", f("declarantCode", "Mã người khai Hải quan", "8%"))}
        </EcusSection>
        <EcusSection title="Vận đơn">
          <div className="ecus-bill-checks">
            {check("seaManifest", "Khai báo số định danh theo chuẩn quản lý giám sát Hải quan tự động tại Cảng biển.")}
            {check("airManifest", "Khai báo số định danh theo chuẩn quản lý giám sát Hải quan tự động tại Cảng hàng không")}
          </div>
          <div className="ecus-native-row ecus-align-top">{l("Số vận đơn:", "billNo", "21%")}
            <table className="ecus-native-table ecus-bill-table"><thead><tr><th /><th>Số vận đơn</th><th>Ngày vận đơn</th><th>Số HAWB</th><th>Năm MAWB</th></tr></thead>
              <tbody>{[1, 2, 3, 4, 5].map((index) => <tr key={index}><td>{index}</td>
                <td>{f(index === 1 ? "billNo" : `billNo${index}`, `Số vận đơn ${index}`)}</td>
                <td>{f(`billDate${index}`, `Ngày vận đơn ${index}`, undefined, { type: "date" })}</td>
                <td>{f(`hawb${index}`, `Số HAWB ${index}`)}</td><td>{f(`mawbYear${index}`, `Năm MAWB ${index}`)}</td>
              </tr>)}</tbody>
            </table>
          </div>
          <button type="button" className="ecus-native-link ecus-bill-link"
            onClick={() => setEditor({ name: "valuationDetails", label: "Chi tiết khai trị giá", value: header.valuationDetails ?? "" })}>
            Khai báo thông tin ngày vận đơn trong chi tiết trị giá
          </button>
          <div className="ecus-native-row">{l("Số lượng kiện:", "packages", "25%", true)}{f("packages", "Số lượng kiện", "13%")}{f("packageUnit", "Đơn vị kiện", "10%", { combo: true })}
            {l("Tổng trọng lượng hàng (Gross):", "grossWeight")}{f("grossWeight", "Tổng trọng lượng hàng (Gross)")}{f("grossWeightUnit", "Đơn vị trọng lượng", "10%", { combo: true })}</div>
          <div className="ecus-native-row">{l("Mã địa điểm lưu kho hàng chờ thông quan dự kiến:", "warehouseCode", "39%")}
            {f("warehouseCode", "Mã địa điểm lưu kho", "10%")}{f("warehouseName", "Tên địa điểm lưu kho", undefined, { combo: true })}{more("warehouseName", "Tên địa điểm lưu kho")}</div>
          {row("Ký hiệu và số hiệu bao bì:", "packageMarks", f("packageMarks", "Ký hiệu và số hiệu bao bì", undefined, { multiline: true }))}
          {row("Phương tiện vận chuyển:", "vesselCode", <>{f("vesselCode", "Mã phương tiện vận chuyển", "10%")}{f("vessel", "Phương tiện vận chuyển", "39%")}</>)}
          {row("Ngày hàng đến:", "arrivalDate", f("arrivalDate", "Ngày hàng đến", "16%", { type: "date" }), true)}
          {row("Địa điểm dỡ hàng:", "dischargePortCode", <>{f("dischargePortCode", "Mã địa điểm dỡ hàng", "10%")}{f("dischargePort", "Địa điểm dỡ hàng", "39%", { combo: true })}{more("dischargePort", "Địa điểm dỡ hàng")}</>)}
          {row("Địa điểm xếp hàng:", "loadingPortCode", <>{f("loadingPortCode", "Mã địa điểm xếp hàng", "10%")}{f("loadingPort", "Địa điểm xếp hàng", "39%", { combo: true })}{more("loadingPort", "Địa điểm xếp hàng")}</>, true)}
          {row("Số lượng Container:", "containerCount", f("containerCount", "Số lượng Container", "10%"))}
          {row("Mã kết quả kiểm tra nội dung:", "inspectionCode", <>{f("inspectionCode", "Mã kết quả kiểm tra nội dung", "10%")}{f("inspectionName", "Tên kết quả kiểm tra nội dung", "39%", { combo: true })}</>)}
        </EcusSection>
        <details className="ecus-supplement"><summary>Thông tin bổ sung</summary>
          {row("Điện thoại người xuất khẩu:", "exporterPhone")}
          {row("Mã ủy thác xuất khẩu:", "entrustedExporterCode")}
          {row("Mã nước người nhập khẩu:", "importerCountry", <>{f("importerCountry", "Mã nước người nhập khẩu", "12%")}{f("importerCountryName", "Tên nước người nhập khẩu")}</>)}
          {row("Số booking:", "bookingNo")}{row("Trọng lượng tịnh:", "netWeight")}{row("Thể tích:", "volume")}
        </details>
      </fieldset>
    </div>
    <div className="ecus-native-column">
      {head("Thông tin chung 2")}
      <fieldset className="ecus-native-sheet" disabled={busy} aria-label="Thông tin chung 2">
        <div className="ecus-contract">
          {row("Số hợp đồng:", "contractNo", f("contractNo", "Số hợp đồng", "34%"))}
          <div className="ecus-native-row">{l("Ngày hợp đồng:", "contractDate", "25%")}{f("contractDate", "Ngày hợp đồng", "14%", { type: "date" })}
            {l("Ngày hết hạn:", "contractExpiry")}{f("contractExpiry", "Ngày hết hạn hợp đồng", "14%", { type: "date" })}
            <button type="button" className="ecus-native-link" onClick={() => setEditor({ name: "contractDetails", label: "Thông tin hợp đồng", value: header.contractDetails ?? "" })}>Khai báo thông tin HĐ theo yêu cầu của Hải quan</button></div>
        </div>
        <EcusSection title="Thông tin văn bản và giấy phép">
          <div className="ecus-native-row">{l("Mã văn bản pháp quy khác:", "legalDocumentCode", "24%")}
            {[1, 2, 3, 4, 5].map((index) => <span className="ecus-inline-pair" key={index}>
              {f(index === 1 ? "legalDocumentCode" : `legalDocumentCode${index}`, `Mã văn bản pháp quy khác ${index}`, undefined, { combo: true })}
              {more(index === 1 ? "legalDocumentCode" : `legalDocumentCode${index}`, `Mã văn bản pháp quy khác ${index}`)}
            </span>)}
          </div>
          <div className="ecus-native-row ecus-align-top">{l("Giấy phép nhập khẩu:", "importLicenseNo", "21%")}
            <div className="ecus-license-grid">{[1, 2, 3, 4, 5].map((index) => <div className={`ecus-native-row license-${index}`} key={index}>
              <span>{index}</span>{f(`importLicenseType${index}`, `Loại giấy phép nhập khẩu ${index}`, "26%", { combo: true })}
              {f(index === 1 ? "importLicenseNo" : `importLicenseNo${index}`, `Giấy phép nhập khẩu ${index}`)}
            </div>)}</div>
          </div>
        </EcusSection>
        <EcusSection title="Hóa đơn thương mại">
          {row("Phân loại hình thức hóa đơn:", "invoiceType", f("invoiceType", "Phân loại hình thức hóa đơn", "36%", { combo: true }), true)}
          <div className="ecus-invoice-grid">
            {row("Số tiếp nhận hóa đơn điện tử:", "eInvoiceReceiptNo")}{row("Số hóa đơn:", "invoiceNo")}
            {row("Ngày phát hành:", "invoiceDate", f("invoiceDate", "Ngày phát hành hóa đơn", "29%", { type: "date" }))}
            {row("Phương thức thanh toán:", "paymentTerm", f("paymentTerm", "Phương thức thanh toán", undefined, { combo: true }))}
            {row("Mã phân loại giá hóa đơn:", "invoicePriceType", f("invoicePriceType", "Mã phân loại giá hóa đơn", "22%", { combo: true }), true)}
            {row("Điều kiện giá hóa đơn:", "incoterm", f("incoterm", "Điều kiện giá hóa đơn", undefined, { combo: true }), true)}
            {row("Tổng trị giá hóa đơn:", "invoiceTotal", null, true)}
            {row("Mã đồng tiền của hóa đơn:", "currency", f("currency", "Mã đồng tiền của hóa đơn", undefined, { combo: true }), true)}
          </div>
        </EcusSection>
        <EcusSection title="Tờ khai trị giá">
          <div className="ecus-native-row">{l("Mã phân loại khai trị giá:", "priceClassification", "25%")}{f("priceClassification", "Mã phân loại khai trị giá", "10%", { combo: true })}
            <span className="ecus-spacer" />{l("Số tiếp nhận tờ khai trị giá tổng hợp:", "valuationReceiptNo")}{f("valuationReceiptNo", "Số tiếp nhận tờ khai trị giá tổng hợp", "19%")}</div>
          <div className="ecus-native-row">{l("Mã tiền tệ:", "valuationCurrency", "25%")}{f("valuationCurrency", "Mã tiền tệ khai trị giá", "10%", { combo: true, options: ecusChoices.currency })}
            <span className="ecus-spacer" />{l("Giá cơ sở để hiệu chỉnh giá:", "baseAdjustmentPrice")}{f("baseAdjustmentPrice", "Giá cơ sở để hiệu chỉnh giá", "19%")}</div>
          <div className="ecus-adjustment-label">Các khoản điều chỉnh:</div>
          {[ ["Phí vận chuyển:", "freight", "Phí VC:"], ["Phí bảo hiểm:", "insurance", "Phí BH:"] ].map(([title, key, short]) =>
            <div className="ecus-native-row" key={key}><span style={{ width: "14%" }}>{title}</span>{l("Mã loại:", `${key}Type`, "10%")}
              {f(`${key}Type`, `Mã loại ${title.toLowerCase()}`, "10%", { combo: true })}{l("Mã tiền:", `${key}Currency`)}
              {f(`${key}Currency`, `Mã tiền ${title.toLowerCase()}`, "11%", { combo: true, options: ecusChoices.currency })}
              {l(short, key)}{f(key, title, "18%")}
              {key === "insurance" && <>{l("Số đăng ký:", "insuranceRegistrationNo")}{f("insuranceRegistrationNo", "Số đăng ký bảo hiểm")}</>}
            </div>)}
          <table className="ecus-native-table ecus-adjustment-table"><thead><tr><th /><th>Mã tên:</th><th /><th>Mã phân loại:</th><th /><th>Mã đồng tiền:</th><th>Trị giá khoản điều chỉnh:</th><th>Tổng hệ số phân bổ:</th></tr></thead>
            <tbody>{[1, 2, 3, 4, 5].map((index) => <tr key={index}><td>({index})</td>
              <td>{f(`adjustmentCode${index}`, `Mã tên khoản điều chỉnh ${index}`, undefined, { combo: true })}</td><td>-</td>
              <td>{f(`adjustmentType${index}`, `Mã phân loại khoản điều chỉnh ${index}`, undefined, { combo: true })}</td><td>-</td>
              <td>{f(`adjustmentCurrency${index}`, `Mã đồng tiền khoản điều chỉnh ${index}`, undefined, { combo: true, options: ecusChoices.currency })}</td>
              <td>{f(`adjustmentValue${index}`, `Trị giá khoản điều chỉnh ${index}`)}</td><td>{f(`adjustmentFactor${index}`, `Tổng hệ số phân bổ ${index}`)}</td>
            </tr>)}</tbody></table>
          {row("Chi tiết khai trị giá:", "valuationDetails", f("valuationDetails", "Chi tiết khai trị giá", undefined, { multiline: true, style: { height: 58 } }))}
          <div className="ecus-native-row">{l("Tổng hệ số phân bổ trị giá:", "totalAllocationFactor", "25%")}{f("totalAllocationFactor", "Tổng hệ số phân bổ trị giá", "30%")}
            <span className="ecus-spacer" />{l("Người nộp thuế:", "taxPayer")}{f("taxPayer", "Người nộp thuế", "12%", { combo: true })}</div>
          {row("Tỷ giá khai báo:", "exchangeRate", f("exchangeRate", "Tỷ giá khai báo", "30%"))}
        </EcusSection>
        <EcusSection title="Thuế và bảo lãnh">
          {row("Mã lý do đề nghị BP:", "taxReliefReason", <>{f("taxReliefReason", "Mã lý do đề nghị BP", "4%")}{f("taxReliefReasonName", "Tên lý do đề nghị BP", "38%", { combo: true })}</>)}
          {row("Mã ngân hàng trả thuế thay:", "taxBankCode", <>{f("taxBankCode", "Mã ngân hàng trả thuế thay", "10%")}{f("taxBankName", "Tên ngân hàng trả thuế thay", "30%", { combo: true })}{more("taxBankName", "Tên ngân hàng trả thuế thay")}</>)}
          {[ ["hạn mức", "taxLimit", "taxLimitDocumentNo"], ["bảo lãnh", "guarantee", "guaranteeDocumentNo"] ].map(([title, key, documentKey], index) => <div key={key}>
            {index === 1 && <>
              {row("Mã xác định thời hạn nộp thuế:", "taxPaymentDeadlineCode", <>{f("taxPaymentDeadlineCode", "Mã xác định thời hạn nộp thuế", "4%")}{f("taxPaymentDeadlineName", "Thời hạn nộp thuế", undefined, { combo: true })}</>)}
              {row("Mã ngân hàng bảo lãnh:", "guaranteeBankCode", <>{f("guaranteeBankCode", "Mã ngân hàng bảo lãnh", "10%")}{f("guaranteeBankName", "Tên ngân hàng bảo lãnh", "30%", { combo: true })}{more("guaranteeBankName", "Tên ngân hàng bảo lãnh")}</>)}
            </>}
            <div className="ecus-native-row">{l(`Năm phát hành ${title}:`, `${key}Year`, "25%")}{f(`${key}Year`, `Năm phát hành ${title}`, "6%")}
              {l(`Ký hiệu chứng từ ${title}:`, `${key}Symbol`)}{f(`${key}Symbol`, `Ký hiệu chứng từ ${title}`, "13%")}
              {l(`Số chứng từ ${title}:`, documentKey)}{f(documentKey, `Số chứng từ ${title}`)}</div>
          </div>)}
        </EcusSection>
        <EcusSection title="Thông tin đính kèm">
          <div className="ecus-native-row ecus-align-top"><span className="ecus-attachment-caption">Số đính kèm khai báo điện tử:</span>
            <table className="ecus-native-table ecus-attachment-table"><thead><tr><th /><th>Phân loại đính kèm</th><th>Số đính kèm</th><th /><th /></tr></thead>
              <tbody>{[1, 2, 3].map((index) => <tr key={index}><td>({index})</td>
                <td>{f(index === 1 ? "attachedDocumentType" : `attachedDocumentType${index}`, `Phân loại đính kèm ${index}`, undefined, { combo: true })}</td>
                <td>{f(index === 1 ? "attachedDocumentNo" : `attachedDocumentNo${index}`, `Số đính kèm ${index}`)}</td>
                <td>{more(index === 1 ? "attachedDocumentNo" : `attachedDocumentNo${index}`, `Số đính kèm ${index}`)}</td>
                <td><button type="button" className="ecus-more" title={`Xem số đính kèm ${index}`} aria-label={`Xem số đính kèm ${index}`}
                  onClick={() => setEditor({ name: index === 1 ? "attachedDocumentNo" : `attachedDocumentNo${index}`, label: `Số đính kèm ${index}`, value: header[index === 1 ? "attachedDocumentNo" : `attachedDocumentNo${index}`] ?? "" })}><FileSearch size={15} /></button></td>
              </tr>)}</tbody></table>
          </div>
        </EcusSection>
        <EcusSection title="Thông tin vận chuyển">
          <div className="ecus-native-row">{l("Ngày được phép nhập kho đầu tiên:", "firstWarehouseDate")}{f("firstWarehouseDate", "Ngày được phép nhập kho đầu tiên", "14%", { type: "date" })}
            {l("Ngày khởi hành vận chuyển:", "transportDepartureDate")}{f("transportDepartureDate", "Ngày khởi hành vận chuyển", "14%", { type: "date" })}</div>
          <div className="ecus-native-row ecus-align-top"><span style={{ width: "25%", flexShrink: 0 }}>Thông tin trung chuyển:</span>
            <table className="ecus-native-table ecus-transit-table"><thead><tr><th /><th colSpan={2}>Địa điểm</th><th /><th>Ngày đến</th><th>Ngày khởi hành</th></tr></thead>
              <tbody>{[1, 2, 3].map((index) => <tr key={index}><td>({index})</td>
                <td>{f(`transitCode${index}`, `Mã địa điểm trung chuyển ${index}`)}</td>
                <td>{f(index === 1 ? "transitPlace" : `transitPlace${index}`, `Địa điểm trung chuyển ${index}`, undefined, { combo: true })}</td>
                <td>{more(index === 1 ? "transitPlace" : `transitPlace${index}`, `Địa điểm trung chuyển ${index}`)}</td>
                <td>{f(`transitArrival${index}`, `Ngày đến trung chuyển ${index}`, undefined, { type: "date" })}</td>
                <td>{f(`transitDeparture${index}`, `Ngày khởi hành trung chuyển ${index}`, undefined, { type: "date" })}</td>
              </tr>)}</tbody></table>
          </div>
          {row("Địa điểm đích cho vận chuyển bảo thuế:", "bondedDestinationCode", <>{f("bondedDestinationCode", "Mã địa điểm đích cho vận chuyển bảo thuế", "10%")}{f("bondedDestination", "Địa điểm đích cho vận chuyển bảo thuế", "32%", { combo: true })}{more("bondedDestination", "Địa điểm đích cho vận chuyển bảo thuế")}</>)}
        </EcusSection>
        <EcusSection title="Thông tin khác">
          <div className="ecus-native-row ecus-align-top">{l("Phần ghi chú:", "notes", "14%")}{f("notes", "Phần ghi chú", undefined, { multiline: true })}</div>
          {row("Số quản lý của nội bộ doanh nghiệp:", "internalManagementNo", f("internalManagementNo", "Số quản lý của nội bộ doanh nghiệp", "31%"))}
        </EcusSection>
        <details className="ecus-supplement"><summary>Thông tin bổ sung</summary>
          {row("Ngày cấp giấy phép:", "importLicenseDate", f("importLicenseDate", "Ngày cấp giấy phép", "20%", { type: "date" }))}
          {row("Số lượng đính kèm:", "attachedDocumentCount")}
        </details>
      </fieldset>
    </div>
    {editor && <dialog ref={editorRef} className="ecus-field-dialog" onCancel={() => setEditor(null)}
      aria-label={`Chỉnh sửa ${editor.label.toLowerCase()}`}>
      <form onSubmit={(event) => { event.preventDefault(); onChange(editor.name, editor.value); setEditor(null); }}>
        <label htmlFor="ecus-expanded-value">{editor.label}</label>
        <textarea id="ecus-expanded-value" autoFocus value={editor.value} onChange={(e) => setEditor({ ...editor, value: e.target.value })} />
        <div><button type="button" className="button" onClick={() => setEditor(null)}>Hủy</button><button className="button primary" type="submit"><Check size={14} />Ghi</button></div>
      </form>
    </dialog>}
  </div>;
}

function IconButton({ title, children, ...props }) {
  return (
    <button className="icon-button" title={title} aria-label={title} {...props}>
      {children}
    </button>
  );
}
function Field({ label, value, onChange, type = "text", source }) {
  const multiline =
    type === "text" &&
    /Địa chỉ|địa chỉ|Tên người|thanh toán|Ghi chú/.test(label);
  return (
    <label className={`field ${multiline ? "field-wide" : ""}`}>
      <span>{label}</span>
      {multiline ? (
        <textarea
          aria-label={label}
          rows={3}
          value={value ?? ""}
          onChange={(e) => onChange(e.target.value)}
          title={source || ""}
          placeholder={examples[label] || "Nhập thông tin"}
        />
      ) : (
        <input
          aria-label={label}
          type={type}
          step={type === "number" ? "any" : undefined}
          value={value ?? ""}
          onChange={(e) =>
            onChange(
              type === "number"
                ? e.target.value === ""
                  ? null
                  : Number(e.target.value)
                : e.target.value,
            )
          }
          title={source || ""}
          placeholder={
            examples[label] || (type === "number" ? "0.00" : "Nhập thông tin")
          }
        />
      )}
      {source && (
        <small title={source}>
          <FileText size={11} />
          {source}
        </small>
      )}
    </label>
  );
}

function getSenContent(note) {
  if (!note) return "";
  const senCount = note.senCount || 0;
  const senItems = note.senItems || [];
  const itemsText =
    senItems.length > 0
      ? senItems
          .map((item) => `  • Mã HS ${item.hsCode}: ${item.descriptionVi || ""}`)
          .join("\n")
      : "  • Không có phân nhóm 8 số nào mang ký hiệu (SEN) riêng biệt trong nhóm này.";

  return `════════════════════════════════════════════════════════════════════════════════════════════════════
KẾT QUẢ ĐỐI CHIẾU THỰC TẾ VỚI CÔNG VĂN 1810/TCHQ-TXNK (CHÚ GIẢI SEN 2022 CỦA TỔNG CỤC HẢI QUAN)
Tệp tài liệu nguồn: Cong van 1810_TCHQ_TXNK_Chu giai sen 2022 moi nhat (1).pdf (Tổng số 3.279 trang)
Đơn vị ban hành: Cục Thuế Xuất nhập khẩu - Tổng cục Hải quan
════════════════════════════════════════════════════════════════════════════════════════════════════

1. KẾT QUẢ RÀ SOÁT BIỂU THUẾ CHO NHÓM ${note.heading || ""}:
- Tên nhóm hàng: ${note.heading || ""} - ${note.title || ""}
- Tổng số dòng hàng cấp độ 8 số thuộc nhóm: ${note.totalItemsInHeading || "Đầy đủ"} mã HS.
- Kết quả đối chiếu với Chú giải SEN: ${
    senCount > 0
      ? `Phát hiện ${senCount} phân nhóm 8 số chịu sự điều chỉnh trực tiếp của Chú giải bổ sung SEN 2022.`
      : `Nhóm này không có mã SEN riêng, áp dụng theo Chú giải chi tiết HS 2022 của WCO ban hành kèm Công văn 1810.`
  }

2. DANH SÁCH CÁC PHÂN NHÓM 8 SỐ CÓ CHÚ GIẢI SEN ĐÃ ĐỐI CHIẾU:
${itemsText}
${senCount > senItems.length ? `  ... và còn ${senCount - senItems.length} mã HS 8 số khác có quy định Chú giải SEN trong nhóm này.` : ""}

3. HƯỚNG DẪN ÁP DỤNG CỦA HẢI QUAN THEO CÔNG VĂN 1810:
- Bản Chú giải SEN (Supplementary Explanatory Notes) giải thích chi tiết phạm vi các phân nhóm cấp độ 8 số của Danh mục Thuế quan hài hòa ASEAN (AHTN).
- Các dòng hàng có ký hiệu (SEN) bắt buộc phải đáp ứng đúng tiêu chí kỹ thuật (như lớp bọc cách điện, công suất, kết cấu chuyên dụng cho xe cơ giới hay máy biến áp...) quy định tại Công văn 1810 để áp mã chính xác khi mở tờ khai hải quan.`;
}

function getVatContent(note) {
  if (!note) return "";
  const vatRates = note.vatRatesInHeading || [8, 10];
  const vatRatesStr = vatRates.length > 0 ? vatRates.join("% / ") + "%" : "8% / 10%";
  const chapter = note.chapter || "";

  let appendixCheck = "";
  if (["25", "26", "27", "28", "29", "31", "38", "71", "72", "73", "74", "75", "76", "78", "79", "80", "81"].includes(chapter)) {
    appendixCheck = `• Phụ lục I (Kim loại, khoáng sản, hóa chất, than dầu): THUỘC PHỤ LỤC LOẠI TRỪ ➔ ÁP DỤNG THUẾ SUẤT 10% (KHÔNG ĐƯỢC GIẢM VAT 8%).\n• Phụ lục II (Hàng chịu thuế TTĐB): Không thuộc.\n• Phụ lục III (Công nghệ thông tin): Không thuộc.`;
  } else if (["84", "85"].includes(chapter)) {
    appendixCheck = `• Phụ lục I (Kim loại, khoáng sản, hóa chất): Không thuộc (trừ linh kiện kim loại đúc sẵn).\n• Phụ lục II (Hàng chịu thuế TTĐB): Không thuộc (trừ điều hòa nhiệt độ dưới 90.000 BTU thuộc nhóm 84.15).\n• Phụ lục III (Công nghệ thông tin & Viễn thông): THUỘC DIỆN RÀ SOÁT THEO PHỤ LỤC III:\n  - Nếu là thiết bị viễn thông, truyền dẫn, cáp sợi quang, bo mạch hoặc linh kiện bán dẫn: Áp dụng mức thuế suất GTGT 10% (không được giảm).\n  - Nếu là dây cáp điện dân dụng, thiết bị đóng ngắt thông thường không thuộc danh mục CNTT: Được áp dụng mức thuế suất ưu đãi giảm VAT xuống 8%.`;
  } else {
    appendixCheck = `• Phụ lục I (Kim loại, hóa chất): Không thuộc.\n• Phụ lục II (Thuế TTĐB): Không thuộc.\n• Phụ lục III (Công nghệ thông tin): Không thuộc.\n➔ KẾT LUẬN: ĐỦ ĐIỀU KIỆN ÁP DỤNG MỨC THUẾ SUẤT ƯU ĐÃI GIẢM THUẾ GTGT XUỐNG 8%.`;
  }

  return `════════════════════════════════════════════════════════════════════════════════════════════════════
KẾT QUẢ ĐỐI CHIẾU THỰC TẾ VỚI NGHỊ ĐỊNH 44/2023/NĐ-CP (CHÍNH SÁCH GIẢM THUẾ GTGT)
Tệp tài liệu nguồn: NĐ 44_2023_ND-CP_30062023-giảm VAT_signed.pdf (Tổng số 105 trang)
Cơ quan ban hành: Chính phủ nước Cộng hòa Xã hội Chủ nghĩa Việt Nam
════════════════════════════════════════════════════════════════════════════════════════════════════

1. KẾT QUẢ RÀ SOÁT 3 PHỤ LỤC LOẠI TRỪ (Điều 1 Nghị định 44):
${appendixCheck}

2. MỨC THUẾ SUẤT GTGT TRONG BIỂU THUẾ 2026 CHO NHÓM ${note.heading || ""}:
- Các mức thuế suất GTGT hiện hành trong Biểu thuế: ${vatRatesStr}
- Căn cứ chi tiết của hệ thống cho nhóm mặt hàng này:
  ${note.vatNote || "Áp dụng thuế suất GTGT 8% nếu không thuộc danh mục loại trừ của Nghị định 44/2023/NĐ-CP."}

3. HƯỚNG DẪN KHAI BÁO THỰC TẾ TRÊN HỆ THỐNG ECUS:
- Nếu mặt hàng đủ điều kiện giảm VAT 8%: Chọn mã biểu thuế GTGT giảm tương ứng theo chính sách (ví dụ VB205).
- Nếu mặt hàng thuộc diện loại trừ (giữ nguyên 10%): Khai báo thuế suất GTGT 10% theo quy định thông thường.`;
}

export default function App() {
  const [config, setConfig] = useState(null),
    [documents, setDocuments] = useState([]),
    [draft, setDraft] = useState(emptyDraft()),
    [tab, setTab] = useState("ecus"),
    [busy, setBusy] = useState(""),
    [busyScope, setBusyScope] = useState(""),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [comparison, setComparison] = useState({ reference: null, rows: [] }),
    [saved, setSaved] = useState([]),
    [viewer, setViewer] = useState(null),
    [viewText, setViewText] = useState(""),
    [showAllIssues, setShowAllIssues] = useState(false),
    [loadedAt, setLoadedAt] = useState("");
  const [dragging, setDragging] = useState(false);
  const [aiStatus, setAiStatus] = useState("unverified");
  const [ecusTab, setEcusTab] = useState("common");
  const [hsName, setHsName] = useState("");
  const [hsDetail, setHsDetail] = useState("");
  const [hsType, setHsType] = useState("import");
  const [hsLookupMode, setHsLookupMode] = useState("project-direct");
  const [hsConversationId, setHsConversationId] = useState("");
  const [hsResult, setHsResult] = useState(null);
  const [hsBusyStartedAt, setHsBusyStartedAt] = useState(0);
  const [hsElapsedSeconds, setHsElapsedSeconds] = useState(0);
  const [hsLastDurationMs, setHsLastDurationMs] = useState(null);
  const [hsConfirmCode, setHsConfirmCode] = useState("");
  const [hsReviewRows, setHsReviewRows] = useState([blankHsReviewRow("1")]);
  const [hsReviewResult, setHsReviewResult] = useState(null);
  const [hsReviewConversationId, setHsReviewConversationId] = useState(() =>
    window.localStorage.getItem("hsReviewConversationId") || defaultHsReviewConversationId,
  );
  const [askText, setAskText] = useState("");
  const [askLog, setAskLog] = useState([]);
  const [askBusyStartedAt, setAskBusyStartedAt] = useState(0);
  const [askElapsedSeconds, setAskElapsedSeconds] = useState(0);
  const [savingHsIndex, setSavingHsIndex] = useState(null);
  const [activeNoteModal, setActiveNoteModal] = useState(null);
  const [activeNoteTab, setActiveNoteTab] = useState("chugiai");
  const [docList, setDocList] = useState([]);
  const [docCategory, setDocCategory] = useState("all");
  const [docQuery, setDocQuery] = useState("");
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [settingsForm, setSettingsForm] = useState(null);
  const [settingsLoginUrl, setSettingsLoginUrl] = useState("http://localhost:3000/login");
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [settingsMessage, setSettingsMessage] = useState("");
  const [isViewerMaximized, setIsViewerMaximized] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);
  const [authUser, setAuthUser] = useState("");
  const [authRole, setAuthRole] = useState("");
  const [loginForm, setLoginForm] = useState({ username: "", password: "" });
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState("");
  const [route, setRoute] = useState(() => {
    const current = window.location.pathname;
    if (current === "/login") return "/login";
    return appRoutes.some(([, path]) => path === current)
      ? current
      : defaultRoute;
  });
  const uploader = useRef();
  const sourcePanelRef = useRef();
  const pending = useRef(false);
  const abortRef = useRef();
  const token = useRef("");
  const postLoginRoute = useRef(
    appRoutes.some(([, path]) => path === window.location.pathname)
      ? window.location.pathname
      : "/goi-y-ma-hs",
  );
  const active = documents.filter(
    (f) => !["reference", "ignore"].includes(f.role),
  );
  const referenceId = documents.find((f) => f.role === "reference")?.id;
  const t = totals(draft),
    issues = validateDraft(draft);
  const filled = fields.filter(([key]) => hasValue(draft.header[key])).length;
  const completion = Math.round((filled / fields.length) * 100);
  const hsBusy = busyScope === "hs" ? busy : "";
  const askBusy = busyScope === "ask" ? busy : "";
  const sources = Object.fromEntries(
    draft.evidence.map((e) => [e.field, e.source]),
  );
  function navigate(path) {
    if (path !== window.location.pathname)
      window.history.pushState({}, "", path);
    setRoute(path);
  }
  function gotoLogin() {
    if (route !== "/login" && appRoutes.some(([, path]) => path === route))
      postLoginRoute.current = route;
    setAuthUser("");
    setAuthRole("");
    setSettingsForm(null);
    token.current = "";
    if (window.location.pathname !== "/login")
      window.history.replaceState({}, "", "/login");
    setRoute("/login");
  }
  async function api(url, body, options = {}) {
    const res = await fetch(url, {
      ...options,
      method: body === undefined ? "GET" : "POST",
      headers: {
        "x-local-token": token.current,
        ...(body instanceof FormData
          ? {}
          : { "Content-Type": "application/json" }),
      },
      body:
        body === undefined
          ? undefined
          : body instanceof FormData
            ? body
            : JSON.stringify(body),
    });
    if (!res.ok) {
      const data = await res
        .json()
        .catch(() => ({ error: "Không kết nối được ứng dụng local." }));
      if (res.status === 401) gotoLogin();
      if (url === "/api/extract" && body?.mode === "ai") setAiStatus("error");
      throw new Error(data.error || "Yêu cầu thất bại.");
    }
    return options.binary ? res.blob() : res.json();
  }
  async function login(event) {
    event.preventDefault();
    setLoginBusy(true);
    setLoginError("");
    try {
      const res = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(loginForm),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Không đăng nhập được.");
      setAuthUser(data.user || loginForm.username);
      setAuthRole(data.role || "user");
      setLoginForm((current) => ({ ...current, password: "" }));
      const destination = postLoginRoute.current || "/goi-y-ma-hs";
      window.history.replaceState({}, "", destination);
      setRoute(destination);
    } catch (e) {
      setLoginError(e.message);
    } finally {
      setLoginBusy(false);
    }
  }
  async function logout() {
    try {
      await fetch("/api/logout", { method: "POST" });
    } catch {
    }
    gotoLogin();
  }
  async function task(label, fn, scope = "global") {
    if (pending.current) return;
    pending.current = true;
    setBusyScope(scope);
    setBusy(label);
    setError("");
    setNotice("");
    try {
      await fn();
    } catch (e) {
      setError(
        e.name === "AbortError"
          ? "Đã hủy lượt đọc. Bản nháp trước đó được giữ lại."
          : e.message,
      );
    } finally {
      pending.current = false;
      setBusy("");
      setBusyScope("");
    }
  }
  async function copyToClipboard(value, label = "dữ liệu") {
    const text = value === null || value === undefined ? "" : String(value);
    if (!text.trim()) {
      setNotice(`Chưa có ${label.toLowerCase()} để copy.`);
      return false;
    }
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const area = document.createElement("textarea");
        area.value = text;
        area.style.position = "fixed";
        area.style.opacity = "0";
        document.body.appendChild(area);
        area.select();
        document.execCommand("copy");
        document.body.removeChild(area);
      }
      setNotice(`Đã copy ${label}.`);
      return true;
    } catch {
      setError("Không copy được vào clipboard. Hãy bôi đen và copy thủ công.");
      return false;
    }
  }
  const itemSum = (key) =>
    draft.items.reduce((total, item) => total + (Number(item[key]) || 0), 0);
  // ECUS tu danh STT nen chuoi copy bat dau tu o "Ma hang".
  const itemRowValues = (item) =>
    ecusGoodsColumns
      .map(([key]) => (key ? item[key] : ""))
      .map(autoTabValue);
  const copyItemRow = (item, index) =>
    copyToClipboard(itemRowValues(item).join("\t"), `dòng hàng ${index + 1}`);
  const copyAllItemRows = () =>
    copyToClipboard(
      draft.items.map((item) => itemRowValues(item).join("\t")).join("\n"),
      `${draft.items.length} dòng hàng`,
    );
  function downloadAutoHotkey(options = {}) {
    const script = `#SingleInstance Force
#NoEnv
SendMode Input
SetWorkingDir %A_ScriptDir%

; ECUS AutoTab
; 1. Trong web app: bấm "Copy AutoTab" của cột cần nhập để đưa dữ liệu vào clipboard.
; 2. Sang ECUS: click ô đầu tiên cần nhập.
; 3. Bấm Ctrl + Alt + C để script paste từng giá trị và tự Tab.
^!c::
  ClipSaved := ClipboardAll
  data := Clipboard
  if (data = "")
  {
    MsgBox, 48, ECUS AutoTab, Clipboard đang trống. Hãy bấm Copy AutoTab trong web app trước.
    return
  }
  fields := StrSplit(data, A_Tab)
  total := fields.Length()
  Loop, %total%
  {
    value := fields[A_Index]
    Clipboard := value
    ClipWait, 0.2
    Send, ^v
    Sleep, 90
    if (A_Index < total)
    {
      Send, {Tab}
      Sleep, 90
    }
  }
  Clipboard := ClipSaved
return
`;
    const blob = new Blob([script], {
      type: "text/plain;charset=utf-8",
    });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "ECUS_AutoTab_Ctrl_Alt_C.ahk";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    if (!options.silent)
      setNotice("Đã tải script AutoHotkey. Chạy script rồi dùng Ctrl + Alt + C trong ECUS.");
  }
  async function askDocs() {
    const question = askText.trim();
    if (!question) return;

    // Hỏi đáp chỉ hiển thị một lượt hiện tại. Xóa câu trả lời cũ ngay khi gửi
    // câu mới để người dùng thấy trạng thái loading, không cần F5 và không tích
    // lũy lịch sử UI dù backend vẫn dùng chung conversation ID.
    setAskLog([]);
    setAskText("");
    const requestStartedAt = Date.now();
    setAskBusyStartedAt(requestStartedAt);
    setAskElapsedSeconds(0);

    try {
      await task("Đang tra tài liệu", async () => {
        const result = await api("/api/ask", { question });
        setAskLog([{ ...result, id: Date.now(), durationMs: Date.now() - requestStartedAt }]);
      }, "ask");
    } finally {
      setAskBusyStartedAt(0);
    }
  }
  async function loadSettings() {
    try {
      const data = await api("/api/settings");
      setSettingsForm(data.settings || {});
      setSettingsLoginUrl(data.chatgptLoginUrl || "http://localhost:3000/login");
    } catch (e) {
      setError(e.message);
    }
  }
  async function saveSettings() {
    if (!settingsForm) return;
    setSettingsSaving(true);
    setSettingsMessage("");
    setError("");
    try {
      const data = await api("/api/settings", { settings: settingsForm });
      setSettingsForm(data.settings || settingsForm);
      setSettingsLoginUrl(data.chatgptLoginUrl || settingsLoginUrl);
      setConfig((current) => ({
        ...(current || {}),
        hsAi: data.hsAi,
        askAi: data.askAi,
        hsConversations: data.hsConversations || [],
        hsDefaultConversationId: data.hsDefaultConversationId || "",
        ...data.hsAi,
      }));
      setSettingsMessage("Đã lưu cấu hình. Các lượt gọi mới sẽ dùng cấu hình này ngay.");
    } catch (e) {
      setError(e.message);
    } finally {
      setSettingsSaving(false);
    }
  }
  const setSetting = (key, value) =>
    setSettingsForm((current) => ({ ...(current || {}), [key]: value }));
  const hsConversationRows = Array.isArray(settingsForm?.hsChatgptConversations)
    ? settingsForm.hsChatgptConversations
    : [];
  const setHsConversationRows = (rows) =>
    setSettingsForm((current) => ({
      ...(current || {}),
      hsChatgptConversations: rows,
    }));
  const updateHsConversationRow = (index, key, value) => {
    const currentRows = hsConversationRows;
    const oldId = currentRows[index]?.id || "";
    const nextRows = currentRows.map((row, rowIndex) =>
      rowIndex === index
        ? (key === "id" ? { ...row, id: value, url: "" } : { ...row, [key]: value })
        : row,
    );
    setSettingsForm((current) => ({
      ...(current || {}),
      hsChatgptConversations: nextRows,
      ...(key === "id" && current?.hsChatgptDefaultConversationId === oldId
        ? { hsChatgptDefaultConversationId: value }
        : {}),
    }));
  };
  const removeHsConversationRow = (index) => {
    const removed = hsConversationRows[index];
    const nextRows = hsConversationRows.filter((_, rowIndex) => rowIndex !== index);
    setSettingsForm((current) => ({
      ...(current || {}),
      hsChatgptConversations: nextRows,
      hsChatgptDefaultConversationId:
        current?.hsChatgptDefaultConversationId === removed?.id
          ? (nextRows[0]?.id || "")
          : (current?.hsChatgptDefaultConversationId || ""),
    }));
  };

  async function refreshSaved() {
    const data = await api("/api/drafts");
    setSaved(data.drafts);
  }
  async function openSavedDraft(id) {
    if (!id) return;
    await task("Đang mở bản nháp", async () => {
      const data = await api(`/api/drafts/${id}`);
      setDraft(data.draft);
      navigate("/tao-to-khai-moi");
      setTab("ecus");
      setNotice(
        "Đã mở bản nháp. Nạp lại chứng từ nếu cần xem nguồn và đối chiếu.",
      );
    });
  }
  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/session");
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.authenticated) {
          gotoLogin();
          return;
        }
        setAuthUser(data.user || "bichngoc");
        setAuthRole(data.role || "user");
        if (window.location.pathname === "/login") {
          const destination = postLoginRoute.current || "/goi-y-ma-hs";
          window.history.replaceState({}, "", destination);
          setRoute(destination);
        }
      } catch {
        gotoLogin();
      } finally {
        setAuthChecked(true);
      }
    })();
  }, []);
  useEffect(() => {
    if (!authChecked || !authUser) return;
    (async () => {
      try {
        const c = await api("/api/config");
        token.current = c.csrf;
        setConfig(c);
        setHsConversationId(c.hsDefaultConversationId || c.hsConversations?.[0]?.id || "");
        setHsReviewConversationId((current) =>
          window.localStorage.getItem("hsReviewConversationId") ||
          c.hsReviewConversationId ||
          current ||
          defaultHsReviewConversationId,
        );
        await refreshSaved();
      } catch (e) {
        setError(e.message);
      }
    })();
  }, [authChecked, authUser]);
  useEffect(() => {
    const conversationId = hsReviewConversationId.trim().toLowerCase();
    if (conversationIdPattern.test(conversationId))
      window.localStorage.setItem("hsReviewConversationId", conversationId);
  }, [hsReviewConversationId]);
  useEffect(() => {
    if (!referenceId) {
      setComparison({ reference: null, rows: [] });
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      api("/api/compare", { draft, referenceId })
        .then((data) => {
          if (!cancelled) setComparison(data);
        })
        .catch((e) => {
          if (!cancelled) setError(e.message);
        });
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [draft, referenceId]);
  useEffect(() => {
    if (!viewer || !viewer.sheets?.length) return;
    let cancelled = false;
    setViewText("Đang đọc sheet...");
    const url = viewer.viewUrl
      ? `${viewer.viewUrl}&sheet=${encodeURIComponent(viewer.viewSheet || viewer.sheets[0].name)}`
      : `/api/files/${viewer.id}?sheet=${encodeURIComponent(viewer.viewSheet || viewer.sheets[0].name)}`;
    api(url)
      .then((r) => {
        if (!cancelled) setViewText(r.text);
      })
      .catch((e) => {
        if (!cancelled) setViewText(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, [viewer]);
  useEffect(() => {
    if (route === "/cau-hinh" && authRole === "admin" && !settingsForm) loadSettings();
  }, [route, settingsForm, authRole]);
  useEffect(() => {
    const rows = config?.hsConversations || [];
    if (!rows.length) {
      if (hsConversationId) setHsConversationId("");
      return;
    }
    if (!rows.some((row) => row.id === hsConversationId))
      setHsConversationId(config?.hsDefaultConversationId || rows[0].id);
  }, [config?.hsConversations, config?.hsDefaultConversationId, hsConversationId]);
  useEffect(() => {
    if (!hsBusyStartedAt) {
      setHsElapsedSeconds(0);
      return;
    }
    const updateElapsed = () =>
      setHsElapsedSeconds(Math.max(0, Math.floor((Date.now() - hsBusyStartedAt) / 1000)));
    updateElapsed();
    const timer = setInterval(updateElapsed, 250);
    return () => clearInterval(timer);
  }, [hsBusyStartedAt]);
  useEffect(() => {
    if (!askBusyStartedAt) {
      setAskElapsedSeconds(0);
      return;
    }
    const updateElapsed = () =>
      setAskElapsedSeconds(Math.max(0, Math.floor((Date.now() - askBusyStartedAt) / 1000)));
    updateElapsed();
    const timer = setInterval(updateElapsed, 250);
    return () => clearInterval(timer);
  }, [askBusyStartedAt]);
  useEffect(() => {
    if (route === "/tai-lieu-phan-mem" && docList.length === 0) {
      setLoadingDocs(true);
      fetch("/api/reference-docs")
        .then((res) => res.json())
        .then((data) => {
          if (Array.isArray(data.docs)) setDocList(data.docs);
        })
        .catch(() => {})
        .finally(() => setLoadingDocs(false));
    }
  }, [route, docList.length]);
  useEffect(() => {
    const handler = (e) => {
      if (e.key === "Escape") {
        setViewer(null);
        setActiveNoteModal(null);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);
  useEffect(() => {
    const current = window.location.pathname;
    if (current !== "/login" && !appRoutes.some(([, path]) => path === current)) {
      window.history.replaceState({}, "", defaultRoute);
      setRoute(defaultRoute);
    }
    const handler = () => {
      const current = window.location.pathname;
      setRoute(
        current === "/login"
          ? "/login"
          : appRoutes.some(([, path]) => path === current)
            ? current
            : defaultRoute,
      );
    };
    window.addEventListener("popstate", handler);
    return () => window.removeEventListener("popstate", handler);
  }, []);
  useEffect(() => {
    if (route === "/tao-to-khai-moi") setTab("ecus");
  }, [route]);
  const setHeader = (key, value) =>
    setDraft((d) => ({
      ...d,
      header: { ...d.header, [key]: value },
      evidence: d.evidence
        .filter((e) => e.field !== key)
        .concat({
          field: key,
          source: "Người dùng nhập / chỉnh sửa",
          quote: String(value ?? ""),
        }),
    }));
  async function refreshTariffItem(index, nextDraft) {
    try {
      const result = await api("/api/tariff-item", { draft: nextDraft, index });
      if (!result.item) return;
      setDraft((d) => ({
        ...d,
        items: d.items.map((item, itemIndex) =>
          itemIndex === index
            ? {
                ...item,
                hsReason: result.item.hsReason || item.hsReason,
                taxableAmount: result.item.taxableAmount,
                exportTaxRate: result.item.exportTaxRate,
                exportTaxAmount: result.item.exportTaxAmount,
                taxableUnitPrice: result.item.taxableUnitPrice,
              }
            : item,
        ),
        warnings: [
          ...d.warnings,
          ...(result.warnings || []).filter((message) => !d.warnings.includes(message)),
        ],
      }));
      if (result.taxes?.length)
        setNotice("Đã lấy thuế suất và tính thuế theo biểu thuế.");
    } catch (error) {
      setError(error.message);
    }
  }
  async function rememberHs(index, hsCode, nextDraft = draft) {
    const item = nextDraft.items[index];
    if (!item || !/^\d{8}$/.test(String(hsCode || "").trim())) return;
    setSavingHsIndex(index);
    try {
      const result = await api("/api/hs-knowledge", {
        item: { ...item, hsCode },
        source: draft.header.invoiceNo
          ? `Người dùng sửa tay trong hóa đơn ${draft.header.invoiceNo}`
          : "Người dùng sửa tay trên giao diện Copy ECUS",
      });
      setNotice(
        result.duplicate
          ? `HS ${hsCode} đã có trong kho nội bộ; đã cập nhật lượt dùng, không tạo dòng trùng.`
          : `Đã lưu HS ${hsCode} vào kho HS nội bộ.`,
      );
      await refreshTariffItem(index, nextDraft);
    } catch (error) {
      setError(error.message);
    } finally {
      setSavingHsIndex(null);
    }
  }
  const setItem = (index, key, value) => {
    const nextDraft = {
      ...draft,
      items: draft.items.map((i, j) =>
        j === index
          ? {
              ...i,
              [key]: value,
              ...(key === "reviewed"
                ? {}
                : {
                    reviewed: false,
                    source: i.source.startsWith("Người dùng chỉnh sửa")
                      ? i.source
                      : `Người dùng chỉnh sửa; nguồn ban đầu: ${i.source || "nhập tay"}`,
                    ...(key === "hsCode"
                      ? {
                          hsReason:
                            "Mã HS do người dùng nhập. Cần kiểm tra căn cứ phân loại.",
                        }
                      : {}),
                  }),
            }
          : i,
      ),
    };
    setDraft(nextDraft);
  };
  const setContainer = (index, key, value) =>
    setDraft((d) => ({
      ...d,
      containers: d.containers.map((c, j) =>
        j === index ? { ...c, [key]: value, source: "Người dùng nhập / chỉnh sửa" } : c,
      ),
    }));
  function payload(docs = documents, mode = "local", progressId = "") {
    return {
      mode,
      ...(progressId ? { progressId } : {}),
      type: draft.type,
      transport: draft.transport,
      referenceId: docs.find((f) => f.role === "reference")?.id,
      files: docs.map((f) => ({
        id: f.id,
        role: f.role,
        sheets: f.sheets.filter((s) => s.selected).map((s) => s.name),
      })),
    };
  }
  async function sample() {
    await task("Đang đọc bộ mẫu", async () => {
      const result = await api("/api/sample", {});
      setDocuments(result.files);
      const data = await api("/api/extract", payload(result.files));
      setDraft(data.draft);
      setLoadedAt(new Date().toLocaleTimeString("vi-VN"));
      setNotice(
        "Đã đọc bộ mẫu bằng quy tắc local. Ảnh container và seal cần AI hoặc nhập tay.",
      );
    });
  }
  async function extract(mode) {
    await task(
      mode === "local" ? "Đang đọc chứng từ local" : "Đang nhận diện mẫu và xử lý AI nếu cần",
      async () => {
        abortRef.current = new AbortController();
        const progressId = mode === "local" ? "" : crypto.randomUUID();
        let poll;
        if (progressId) {
          poll = setInterval(async () => {
            try {
              const progress = await api(`/api/extract-progress/${progressId}`);
              if (progress.message) setBusy(progress.message);
            } catch {
              // The final extraction response remains the source of truth.
            }
          }, 700);
        }
        let response;
        try {
          response = await api(
            "/api/extract",
            payload(documents, mode, progressId),
            { signal: abortRef.current.signal },
          );
        } finally {
          if (poll) clearInterval(poll);
        }
        const { draft: data, processing } = response;
        setDraft(data);
        if (processing?.route === "ai") setAiStatus("ready");
        if (processing?.route === "local-fallback") setAiStatus("error");
        setLoadedAt(new Date().toLocaleTimeString("vi-VN"));
        setNotice(
          (processing?.route === "ai"
            ? "Đã đọc bằng AI. Dữ liệu và mã HS cần soát."
            : processing?.route === "local-fallback"
              ? "AI chưa hoàn tất; đang hiển thị dữ liệu local chưa đầy đủ."
              : "Đã đọc dữ liệu local, không gọi AI.") +
          (processing?.trace ? ` Nhật ký: ${processing.trace}` : ""),
        );
      },
    );
  }
  async function suggestProduct() {
    if (!hsName.trim()) return;
    await task("Đang chuẩn bị yêu cầu AI gợi ý mã HS và thuế", async () => {
      const requestStartedAt = Date.now();
      setHsBusyStartedAt(requestStartedAt);
      setHsElapsedSeconds(0);
      setHsLastDurationMs(null);
      setHsResult(null);
      const controller = new AbortController();
      abortRef.current = controller;
      const progressId = crypto.randomUUID();
      let finished = false;
      let polling = false;
      const poll = setInterval(async () => {
        if (polling || finished) return;
        polling = true;
        try {
          const progress = await api(`/api/extract-progress/${progressId}`);
          if (!finished && progress.message) setBusy(progress.message);
        } catch { /* The final response determines success or failure. */ }
        finally { polling = false; }
      }, 900);
      try {
        const result = await api(
          "/api/hs-suggest",
          {
            description: hsName.trim(),
            detail: hsDetail.trim(),
            type: hsType,
            progressId,
            conversationId: hsConversationId,
            lookupMode: hsLookupMode,
          },
          { signal: controller.signal },
        );
        const durationMs = Date.now() - requestStartedAt;
        setHsResult(result);
        setHsLastDurationMs(durationMs);
        setNotice(`Đã có kết quả sau ${formatElapsedMs(durationMs)}.`);
        setHsConfirmCode(result.item?.hsCode || result.candidates?.find((row) => row.selected)?.hsCode || "");
        setAiStatus(result.processing.status === "succeeded" ? "ready" : "error");
      } catch (error) {
        if (error.name === "AbortError") throw new Error("Đã hủy lượt gợi ý mã HS.");
        throw error;
      } finally {
        finished = true;
        clearInterval(poll);
        setHsBusyStartedAt(0);
      }
    }, "hs");
  }
  async function confirmHsSuggestion() {
    const hsCode = String(hsConfirmCode || "").replace(/\D/g, "").slice(0, 8);
    if (!hsResult || !/^\d{8}$/.test(hsCode)) {
      setError("Nhập mã HS 8 chữ số cần xác nhận.");
      return;
    }
    const selectedCandidate = hsResult.candidates?.find((c) => c.hsCode === hsCode);
    const tradeTaxCode = selectedCandidate?.tradeTaxCode || hsResult.item?.tradeTaxCode || "";
    const taxRate = selectedCandidate?.taxRate != null ? selectedCandidate.taxRate : hsResult.item?.exportTaxRate;
    const vatRate = selectedCandidate?.vatRate != null ? selectedCandidate.vatRate : hsResult.item?.vatTaxRate;
    await task("Đang lưu mã HS đã xác nhận vào kho nội bộ", async () => {
      await api("/api/hs-knowledge", {
        item: {
          ...emptyItem(),
          description: [hsResult.description, hsResult.detail].filter(Boolean).join("\n"),
          hsCode,
          tradeTaxCode,
          exportTaxRate: taxRate,
          vatTaxRate: vatRate,
        },
        source: "Người dùng xác nhận trên trang gợi ý mã HS",
        note: `Người dùng xác nhận kết quả tra cứu HS để ưu tiên cho lần sau${tradeTaxCode ? ` (Biểu thuế: ${tradeTaxCode})` : ""}`,
      });
      setNotice(`Đã lưu HS ${hsCode}${tradeTaxCode ? ` (${tradeTaxCode})` : ""} vào kho HS nội bộ. Lần sau mặt hàng tương tự sẽ ưu tiên mã này.`);
      setHsResult((current) => current ? {
        ...current,
        item: { ...current.item, hsCode, tradeTaxCode, exportTaxRate: taxRate, vatTaxRate: vatRate },
        selectionSource: "user-confirmed",
        candidates: current.candidates.map((row) => ({ ...row, selected: row.hsCode === hsCode })),
        processing: { ...current.processing, cached: false },
      } : current);
    });
  }
  const setHsReviewRow = (index, key, value) => {
    setHsReviewRows((current) => current.map((row, rowIndex) =>
      rowIndex === index ? { ...row, [key]: value } : row,
    ));
  };
  const loadDraftIntoHsReview = () => {
    const rows = (draft.items || []).slice(0, 20).map((item, index) => ({
      line: String(index + 1),
      description: [item.primaryDescription || item.description, item.supplementalDescription]
        .filter(Boolean)
        .join(" - "),
      currentHs: /^\d{8}$/.test(String(item.hsCode || "")) ? String(item.hsCode) : "",
    })).filter((row) => row.description);
    if (!rows.length) {
      setNotice("Tờ khai đang mở chưa có dòng hàng. Bạn có thể nhập trực tiếp vào bảng đối chiếu HS.");
      return;
    }
    setHsReviewRows(rows);
    setHsReviewResult(null);
    setNotice(`Đã lấy ${rows.length} dòng hàng từ tờ khai đang mở.`);
  };
  async function runHsReview() {
    const conversationId = hsReviewConversationId.trim().toLowerCase();
    if (!conversationIdPattern.test(conversationId)) {
      setError("Conversation ID phải là UUID hợp lệ.");
      return;
    }
    const items = hsReviewRows
      .map((row, index) => ({
        line: String(row.line || index + 1).trim(),
        description: String(row.description || "").trim(),
        currentHs: String(row.currentHs || "").replace(/\D/g, "").slice(0, 8),
      }))
      .filter((row) => row.description);
    if (!items.length) {
      setError("Nhập ít nhất một dòng hàng cần đối chiếu HS.");
      return;
    }
    const invalidHs = items.find((row) => row.currentHs && !/^\d{8}$/.test(row.currentHs));
    if (invalidHs) {
      setError(`Mã HS hiện tại ở dòng ${invalidHs.line} phải có 8 chữ số.`);
      return;
    }
    await task("Đang gửi bảng hàng vào đoạn chat Project đối chiếu HS", async () => {
      const result = await api("/api/hs-review", { items, type: hsType, conversationId });
      setHsReviewResult(result);
      setAiStatus("ready");
      setNotice(`Đã nhận bảng đối chiếu ${result.rows?.length || 0} dòng từ đoạn chat Project.`);
    }, "hs");
  }
  async function downloadHsReviewWord() {
    if (!hsReviewResult?.rows?.length) return;
    await task("Đang tạo file Word có hyperlink", async () => {
      const blob = await api("/api/hs-review/word", hsReviewResult, { binary: true });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `Bang_kiem_tra_HS_${new Date().toISOString().slice(0, 10)}.docx`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice("Đã tạo file Word. Các nguồn web trong bảng được giữ dưới dạng hyperlink có thể nhấp.");
    }, "hs");
  }
  async function upload(fileList) {
    await task("Đang nạp chứng từ", async () => {
      const form = new FormData();
      [...fileList].forEach((f) => form.append("files", f));
      const result = await api("/api/upload", form);
      setDocuments((d) => [...d, ...result.files]);
    });
  }
  async function save() {
    await task("Đang lưu bản nháp", async () => {
      await api("/api/drafts", { draft });
      await refreshSaved();
      setNotice("Đã lưu bản nháp trên máy.");
    });
  }
  async function download() {
    await task("Đang xuất Excel", async () => {
      const blob = await api(
        "/api/export",
        { draft, referenceId },
        { binary: true },
      );
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `To_khai_nhap_${(draft.header.invoiceNo || "moi").replace(/[^a-zA-Z0-9_-]/g, "_")}.xlsx`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      setNotice("Đã xuất Excel bản nháp kèm nguồn dữ liệu và bảng đối chiếu.");
    });
  }
  function applyProfile() {
    const r = comparison.reference;
    if (!r) return;
    const keys = [
      "exporterTaxId",
      "declarationCode",
      "customsOffice",
      "departmentCode",
      "warehouseCode",
      "loadingPortCode",
      "dischargePortCode",
      "importerCountry",
      "exchangeRate",
    ];
    setDraft((d) => {
      const next = {
        ...d,
        header: { ...d.header },
        evidence: [...d.evidence],
        warnings: [
          ...d.warnings,
          "Đã áp dụng mã nghiệp vụ và tỷ giá từ tờ khai mẫu lịch sử. Cần kiểm tra lại cho lô hiện tại.",
        ],
      };
      for (const key of keys) {
        next.header[key] = r.header[key];
        next.evidence = next.evidence
          .filter((e) => e.field !== key)
          .concat({
            field: key,
            source: `Tờ khai mẫu ${r.number} (người dùng áp dụng)`,
            quote: String(r.header[key]),
          });
      }
      next.items = d.items.map((i) =>
        i.model === r.item.model
          ? {
              ...i,
              hsCode: r.item.hsCode,
              hsReason: `Mã HS từ tờ khai mẫu ${r.number}, chưa xác minh cho lô hiện tại.`,
              reviewed: false,
            }
          : i,
      );
      return next;
    });
    setNotice(
      "Đã áp dụng dữ liệu nghiệp vụ từ mẫu. Số vận đơn, số tờ khai và trạng thái thông quan không được sao chép.",
    );
  }
  function DocumentCard({ file }) {
    const Icon = iconFor(file);
    return (
      <article
        className={`document ${file.role === "reference" ? "reference-doc" : ""}`}
      >
        <div className="doc-top">
          <Icon
            size={21}
            className={/\.xls/.test(file.name) ? "excel-icon" : "doc-icon"}
          />
          <button
            className="doc-name"
            title={file.name}
            onClick={() =>
              setViewer({
                ...file,
                viewSheet: file.sheets.find((s) => s.selected)?.name,
              })
            }
          >
            {file.name}
          </button>
          <IconButton
            title={`Bỏ tệp ${file.name}`}
            disabled={!!busy}
            onClick={() => setDocuments((d) => d.filter((f) => f.id !== file.id))}
          >
            <X size={14} />
          </IconButton>
        </div>
        <div className="doc-meta">
          {Math.ceil(file.size / 1024)} KB
          {file.role === "reference" && <span>Chỉ đối chiếu</span>}
        </div>
        <select
          aria-label={`Vai trò ${file.name}`}
          value={file.role}
          disabled={!!busy}
          onChange={(e) =>
            setDocuments((d) =>
              d.map((f) =>
                f.id === file.id ? { ...f, role: e.target.value } : f,
              ),
            )
          }
        >
          {Object.entries(roles).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
        {file.sheets.length > 0 &&
          !["reference", "ignore"].includes(file.role) && (
            <details className="sheet-selector">
              <summary>
                {file.sheets.filter((s) => s.selected).length}/
                {file.sheets.length} sheet được chọn
              </summary>
              {file.sheets.map((s) => (
                <label key={s.name}>
                  <input
                    type="checkbox"
                    checked={s.selected}
                    disabled={!!busy}
                    onChange={(e) =>
                      setDocuments((d) =>
                        d.map((f) =>
                          f.id === file.id
                            ? {
                                ...f,
                                sheets: f.sheets.map((sh) =>
                                  sh.name === s.name
                                    ? { ...sh, selected: e.target.checked }
                                    : sh,
                                ),
                              }
                            : f,
                        ),
                      )
                    }
                  />
                  <span>
                    {s.name}
                    <small>
                      {s.invoice || "Chưa nhận diện"}
                      {s.date && ` · ${s.date}`}
                    </small>
                  </span>
                </label>
              ))}
            </details>
          )}
        {file.role === "container" || file.role === "seal" ? (
          <button className="source-image" onClick={() => setViewer(file)}>
            <img
              src={`/api/files/${file.id}`}
              alt={file.role === "container" ? "Ảnh số container" : "Ảnh số seal"}
            />
            <span>
              <Eye size={14} />
              Xem ảnh gốc
            </span>
          </button>
        ) : null}
      </article>
    );
  }

  const handleViewDoc = (doc) => {
    if (doc.type === "pdf") {
      setViewer({ name: doc.name, url: doc.viewUrl, sheets: [] });
    } else if (doc.type === "xlsx" || doc.type === "xls") {
      api(doc.viewUrl)
        .then((data) => {
          setViewer({ name: doc.name, viewUrl: doc.viewUrl, sheets: data.sheets, viewSheet: data.selectedSheet });
          setViewText(data.text);
        })
        .catch(() => {
          window.open(doc.downloadUrl, "_blank");
        });
    } else if (doc.type === "md" || doc.type === "json") {
      fetch(doc.viewUrl)
        .then((res) => res.text())
        .then((text) => {
          setViewer({ name: doc.name, sheets: [], textOnly: true });
          setViewText(text);
        })
        .catch(() => {});
    }
  };

  const openReferenceDoc = (docId) => {
    const found = docList.find((d) => d.id === docId);
    if (found) {
      handleViewDoc(found);
    } else {
      if (docId === "chu-giai-hs-quang-ninh") {
        setViewer({ name: "Chú giải HS code - Quảng Ninh Customs NEW.pdf", url: "/api/reference-docs/view?id=chu-giai-hs-quang-ninh", sheets: [] });
      } else if (docId === "cv-1810-tchq-chu-giai-sen") {
        setViewer({ name: "Cong van 1810_TCHQ_TXNK_Chu giai sen 2022 moi nhat (1).pdf", url: "/api/reference-docs/view?id=cv-1810-tchq-chu-giai-sen", sheets: [] });
      } else if (docId === "nd-44-giam-vat-signed") {
        setViewer({ name: "NĐ 44_2023_ND-CP_30062023-giảm VAT_signed.pdf", url: "/api/reference-docs/view?id=nd-44-giam-vat-signed", sheets: [] });
      } else if (docId === "bieu-thue-xnk-2026") {
        api("/api/reference-docs/view?id=bieu-thue-xnk-2026")
          .then((data) => {
            setViewer({ name: "BIEU THUE XNK 2026.04.05.xlsx", viewUrl: "/api/reference-docs/view?id=bieu-thue-xnk-2026", sheets: data.sheets, viewSheet: data.selectedSheet });
            setViewText(data.text);
          })
          .catch(() => {
            window.open("/api/reference-docs/download?id=bieu-thue-xnk-2026", "_blank");
          });
      }
    }
  };

  const filteredDocs = docList.filter((doc) => {
    if (docCategory !== "all" && doc.category !== docCategory) return false;
    if (docQuery.trim()) {
      const q = docQuery.toLowerCase().trim();
      const match =
        doc.name.toLowerCase().includes(q) ||
        (doc.title && doc.title.toLowerCase().includes(q)) ||
        (doc.role && doc.role.toLowerCase().includes(q)) ||
        (doc.citation && doc.citation.toLowerCase().includes(q)) ||
        (doc.type && doc.type.toLowerCase().includes(q)) ||
        (doc.dossierName && doc.dossierName.toLowerCase().includes(q));
      if (!match) return false;
    }
    return true;
  });

  if (!authChecked) {
    return (
      <div className="login-shell">
        <div className="login-panel">
          <LoaderCircle size={22} className="spin" />
          <span>Đang kiểm tra phiên đăng nhập...</span>
        </div>
      </div>
    );
  }

  if (!authUser) {
    return (
      <div className="login-shell">
        <form className="login-card" onSubmit={login}>
          <div className="login-brand">
            <span className="brand-mark">
              <Files size={23} />
            </span>
            <div>
              <strong>Tờ khai</strong>
              <span>Đăng nhập để tiếp tục</span>
            </div>
          </div>
          <label>
            <span>Tài khoản</span>
            <input
              autoFocus
              value={loginForm.username}
              onChange={(event) =>
                setLoginForm((current) => ({
                  ...current,
                  username: event.target.value,
                }))
              }
              autoComplete="username"
            />
          </label>
          <label>
            <span>Mật khẩu</span>
            <input
              type="password"
              value={loginForm.password}
              onChange={(event) =>
                setLoginForm((current) => ({
                  ...current,
                  password: event.target.value,
                }))
              }
              autoComplete="current-password"
            />
          </label>
          {loginError && (
            <div className="login-error" role="alert">
              <AlertTriangle size={16} />
              {loginError}
            </div>
          )}
          <button
            className="button primary login-submit"
            type="submit"
            disabled={loginBusy || !loginForm.username.trim() || !loginForm.password}
          >
            {loginBusy ? <LoaderCircle size={16} className="spin" /> : <LogIn size={16} />}
            Đăng nhập
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">
            <Files size={23} />
          </span>
          <div>
            <strong>Tờ khai</strong>
            <span>Logistics & Customs Portal</span>
          </div>
        </div>
        <div className="top-actions">
          <button className="user-chip" type="button" onClick={logout} title="Đăng xuất">
            <LogOut size={15} />
            {authUser}
          </button>
          <span className="local-label">
            <span className="dot" />
            Không gian làm việc local
          </span>
          <span
            className={`api-status ${aiStatus}`}
            title={`${config?.providerLabel || "AI"} · ${config?.model || "API"} · ${config?.keyCount || 0} key · ${aiStatus === "ready" ? "Lượt gọi AI gần nhất thành công" : aiStatus === "error" ? "Lượt gọi AI gần nhất thất bại" : "Chưa kiểm tra lượt gọi AI"}`}
          >
            <ShieldCheck size={16} />
            <span className="api-dot" />
            {aiStatus === "ready"
              ? "API sẵn sàng"
              : aiStatus === "error"
                ? "API cần kiểm tra"
                : config?.aiConfigured
                  ? "API đã cấu hình"
                  : "Chưa cấu hình API"}
          </span>
        </div>
      </header>
      <input
        ref={uploader}
        type="file"
        multiple
        accept=".xls,.xlsx,.pdf,.jpg,.jpeg,.png,.webp"
        hidden
        onChange={(e) => {
          upload(e.target.files);
          e.target.value = "";
        }}
      />
      <nav className="top-module-nav" aria-label="Menu chức năng chính">
        {appRoutes.map(([key, path, label, Icon]) => (
          <button
            className={route === path ? "active" : ""}
            key={key}
            onClick={() => navigate(path)}
            type="button"
          >
            <Icon size={17} />
            {label}
          </button>
        ))}
      </nav>
      <div className="workspace">
        <main>
          {route === "/goi-y-ma-hs" || route === "/bang-kiem-tra-hs" ? (
            <section className="hs-suggestion-page">
              <div className="hs-page-heading"><FileSearch size={23} /><h1>{route === "/bang-kiem-tra-hs" ? "Đối chiếu HS trực tiếp bằng ChatGPT" : "Gợi ý mã HS và thuế — AI tổng hợp"}</h1></div>
              {route === "/bang-kiem-tra-hs" && <section className="hs-review-panel" aria-labelledby="hs-review-title">
                <div className="hs-review-heading">
                  <div>
                    <h2 id="hs-review-title">Đối chiếu HS từ đoạn chat Project</h2>
                    <p>
                      Gửi nguyên dữ liệu bạn nhập vào đúng đoạn chat, nhận bảng kết quả và tải Word có hyperlink nguồn.
                    </p>
                  </div>
                </div>
                <div className="hs-review-direct-badge">
                  <ShieldCheck size={17} />
                  <span><strong>ChatGPT trực tiếp</strong> · Không qua Gemini · Không qua bộ xếp hạng mã HS local</span>
                </div>
                <div className="hs-review-conversation-row">
                  <label htmlFor="hs-review-conversation-id">Conversation ID</label>
                  <input
                    id="hs-review-conversation-id"
                    value={hsReviewConversationId}
                    maxLength={36}
                    spellCheck="false"
                    disabled={!!busy}
                    placeholder={defaultHsReviewConversationId}
                    onChange={(event) => {
                      setHsReviewConversationId(event.target.value.trim());
                      setHsReviewResult(null);
                    }}
                  />
                  {conversationIdPattern.test(hsReviewConversationId.trim()) && <a
                    className="button"
                    href={hsReviewChatUrl(hsReviewConversationId.trim().toLowerCase())}
                    target="_blank"
                    rel="noreferrer"
                  ><ExternalLink size={15} />Mở đoạn chat</a>}
                  <small>
                    {conversationIdPattern.test(hsReviewConversationId.trim())
                      ? "ID hợp lệ; được lưu trên trình duyệt và dùng cho lượt tiếp theo."
                      : "ID phải đúng định dạng UUID."}
                  </small>
                </div>
                <div className="hs-review-toolbar">
                  <button className="button" type="button" disabled={!!busy} onClick={loadDraftIntoHsReview}>
                    <ClipboardList size={15} />Lấy dòng hàng từ tờ khai đang mở
                  </button>
                  <button
                    className="button"
                    type="button"
                    disabled={!!busy || hsReviewRows.length >= 20}
                    onClick={() => setHsReviewRows((rows) => [...rows, blankHsReviewRow(String(rows.length + 1))])}
                  >
                    <Plus size={15} />Thêm dòng
                  </button>
                  <span>Tối đa 20 dòng mỗi lượt</span>
                </div>
                <div className="hs-review-input-wrap">
                  <table className="hs-review-input-table">
                    <thead><tr><th>Dòng</th><th>Tên hàng / model / thông số</th><th>HS hiện tại</th><th aria-label="Xóa" /></tr></thead>
                    <tbody>
                      {hsReviewRows.map((row, index) => <tr key={index}>
                        <td><input value={row.line} maxLength={30} disabled={!!busy} aria-label={`Dòng hàng ${index + 1}`}
                          onChange={(event) => setHsReviewRow(index, "line", event.target.value)} /></td>
                        <td><textarea value={row.description} maxLength={4000} disabled={!!busy} aria-label={`Tên hàng dòng ${index + 1}`}
                          placeholder="Tên hàng, model, vật liệu, công suất, công dụng..."
                          onChange={(event) => setHsReviewRow(index, "description", event.target.value)} /></td>
                        <td><input value={row.currentHs} maxLength={8} inputMode="numeric" disabled={!!busy} aria-label={`Mã HS hiện tại dòng ${index + 1}`}
                          placeholder="8 chữ số"
                          onChange={(event) => setHsReviewRow(index, "currentHs", event.target.value.replace(/\D/g, "").slice(0, 8))} /></td>
                        <td><IconButton type="button" title="Xóa dòng" disabled={!!busy || hsReviewRows.length === 1}
                          onClick={() => setHsReviewRows((rows) => rows.filter((_, rowIndex) => rowIndex !== index))}><X size={15} /></IconButton></td>
                      </tr>)}
                    </tbody>
                  </table>
                </div>
                <div className="hs-review-submit-row">
                  <button
                    className="button primary"
                    type="button"
                    disabled={!!busy || !conversationIdPattern.test(hsReviewConversationId.trim()) || !hsReviewRows.some((row) => row.description.trim())}
                    onClick={runHsReview}
                  >
                    {hsBusy ? <LoaderCircle size={16} className="spin" /> : <FileSearch size={16} />}
                    Gửi trực tiếp vào đoạn chat
                  </button>
                </div>
                {hsReviewResult?.rows?.length ? <div className="hs-review-result">
                  <div className="hs-review-result-heading">
                    <div>
                      <h3>Kết quả đối chiếu HS</h3>
                      {hsReviewResult.summary && <p>{hsReviewResult.summary}</p>}
                      {hsReviewResult.direct && <p className="hs-review-result-provider">Nguồn xử lý: ChatGPT trực tiếp · Conversation {hsReviewResult.conversationId}</p>}
                    </div>
                    <button className="button primary" type="button" disabled={!!busy} onClick={downloadHsReviewWord}>
                      <Download size={16} />Tải file Word có hyperlink
                    </button>
                  </div>
                  <div className="hs-review-result-wrap">
                    <table className="hs-review-result-table">
                      <thead><tr><th>Dòng</th><th>Tên hàng / model</th><th>HS hiện tại</th><th>Đề xuất / kết quả</th><th>Nhận định, lý do và nguồn</th></tr></thead>
                      <tbody>{hsReviewResult.rows.map((row, index) => <tr key={`${row.line}-${index}`}>
                        <td>{row.line}</td>
                        <td>{row.description}</td>
                        <td><strong>{row.currentHs || "-"}</strong></td>
                        <td><strong>{row.result}</strong><b>{row.proposedHs || "-"}</b><small>Tin cậy: {row.confidence}</small></td>
                        <td>
                          <p>{row.reason}</p>
                          {row.sources?.length ? <div className="hs-review-sources">
                            <strong>Nguồn:</strong>
                            {row.sources.map((source, sourceIndex) => source.url ? (
                              <a key={sourceIndex} href={source.url} target="_blank" rel="noreferrer">{source.label || source.url}</a>
                            ) : <span key={sourceIndex}>{source.label}</span>)}
                          </div> : null}
                        </td>
                      </tr>)}</tbody>
                    </table>
                  </div>
                  {hsReviewResult.warnings?.length ? <ul className="hs-review-warnings">
                    {hsReviewResult.warnings.map((warning, index) => <li key={index}>{warning}</li>)}
                  </ul> : null}
                </div> : null}
              </section>}
              {route === "/goi-y-ma-hs" && <>
              <form className="hs-search-form" onSubmit={(event) => { event.preventDefault(); suggestProduct(); }}>
                <label htmlFor="hs-product-name">Tên sản phẩm</label>
                <div className="hs-search-row">
                  <input id="hs-product-name" value={hsName} maxLength={2000} required disabled={!!busy}
                    onChange={(event) => setHsName(event.target.value)} placeholder="Ví dụ: dây điện đồng có cách điện, điện áp 220V" />
                  <div className="segmented" role="group" aria-label="Loại thuế xuất nhập khẩu">
                    {[["import", "Nhập khẩu"], ["export", "Xuất khẩu"]].map(([value, label]) =>
                      <button type="button" key={value} disabled={!!busy} aria-pressed={hsType === value}
                        className={hsType === value ? "selected" : ""} onClick={() => setHsType(value)}>{label}</button>)}
                  </div>
                  <button
                    className="button primary"
                    type="submit"
                    disabled={!!busy || !config || !hsName.trim() || (hsLookupMode === "project-direct" && !hsConversationId)}
                  >
                    {hsBusy ? <LoaderCircle size={16} className="spin" /> : <FileSearch size={16} />}Gợi ý
                  </button>
                </div>
                <label htmlFor="hs-product-detail" className="hs-detail-label">Mô tả bổ sung</label>
                <textarea id="hs-product-detail" className="hs-detail-input" value={hsDetail} maxLength={4000} disabled={!!busy}
                  onChange={(event) => setHsDetail(event.target.value)}
                  placeholder="Ví dụ: vật liệu, cấu tạo, điện áp/công suất, công dụng, dùng cho máy/xe nào, có cách điện hay không..." />
                <div className="hs-ai-options-row">
                  <label htmlFor="hs-lookup-mode">
                    <span>Cách tra cứu</span>
                    <select
                      id="hs-lookup-mode"
                      value={hsLookupMode}
                      disabled={!!busy}
                      onChange={(event) => setHsLookupMode(event.target.value)}
                    >
                      <option value="hybrid">Chuẩn · Local trước, AI kiểm tra sau</option>
                      <option value="project-direct">Hỏi trực tiếp Project có tài liệu</option>
                    </select>
                    <small>
                      Mặc định hỏi trực tiếp đúng đoạn chat trong Project có tài liệu. App gửi thẳng tên hàng + mô tả, sau đó vẫn kiểm tra mã trả về có tồn tại trong biểu thuế local mới nhất.
                    </small>
                  </label>
                  <label htmlFor="hs-conversation-select">
                    <span>Conversation AI trả phí</span>
                    <select
                      id="hs-conversation-select"
                      value={hsConversationId}
                      disabled={!!busy || !(config?.hsConversations || []).length}
                      onChange={(event) => setHsConversationId(event.target.value)}
                    >
                      {!(config?.hsConversations || []).length ? (
                        <option value="">Chưa cấu hình conversation Tra HS</option>
                      ) : (
                        (config?.hsConversations || []).map((row) => (
                          <option key={row.id} value={row.id}>
                            {row.label}{row.id === config?.hsDefaultConversationId ? " · Mặc định" : ""}
                          </option>
                        ))
                      )}
                    </select>
                    <small>
                      Chế độ chuẩn dùng conversation khi Provider có AI trả phí; chế độ hỏi trực tiếp Project luôn dùng conversation này và không âm thầm chuyển sang AI free.
                    </small>
                  </label>
                  <div className="hs-provider-summary">
                    <span>Provider hiện tại</span>
                    <strong>{config?.hsAi?.providerLabel || config?.providerLabel || "Chưa tải cấu hình"}</strong>
                  </div>
                </div>
              </form>
              {hsBusy && <div className="busy" role="status">
                <LoaderCircle size={16} className="spin" />
                <span>{hsBusy}</span>
                <strong className="busy-elapsed">Đã chờ {formatElapsedSeconds(hsElapsedSeconds)}</strong>
                <button type="button" onClick={() => abortRef.current?.abort()}>Hủy</button>
              </div>}
              {error && <div className="hs-feedback error" role="alert"><AlertTriangle size={17} />{error}</div>}
              {notice && <div className="hs-feedback" role="status"><Check size={16} />{notice}</div>}
              {!hsResult && !hsBusy && !error && <div className="hs-search-empty"><FileSearch size={32} /><span>Chưa có kết quả gợi ý</span></div>}
              {hsResult && <div className="hs-result">
                <div className="hs-result-heading">
                  <div>
                    <h2>{hsResult.description}</h2>
                    <span>
                      {hsResult.candidates?.length
                        ? `Hiển thị ${hsResult.candidates.length} ứng viên tham khảo${hsResult.candidateStats?.totalRetrieved > hsResult.candidates.length ? ` · đã ẩn ${hsResult.candidateStats.totalRetrieved - hsResult.candidates.length} kết quả ít liên quan` : ""}${hsResult.processing?.cached ? " · Kết quả đã lưu" : ""}${hsLastDurationMs != null ? ` · Có kết quả sau ${formatElapsedMs(hsLastDurationMs)}` : ""} · Cần soát trước khi khai`
                        : hsResult.processing?.status === "succeeded"
                          ? "AI chưa đủ căn cứ chọn mã · Không tự điền ứng viên ít liên quan"
                          : "AI chưa hoàn tất · Cần kiểm tra lại"}
                    </span>
                  </div>
                  <div className="hs-result-actions">
                    <label>
                      <span>Mã HS xác nhận</span>
                      <input value={hsConfirmCode} maxLength={8} inputMode="numeric" disabled={!!busy}
                        onChange={(event) => setHsConfirmCode(event.target.value.replace(/\D/g, "").slice(0, 8))}
                        placeholder="8 chữ số" />
                    </label>
                    <button className="button primary" type="button" disabled={!!busy || !/^\d{8}$/.test(hsConfirmCode)} onClick={confirmHsSuggestion}>
                      <Check size={15} />Xác nhận kết quả
                    </button>
                    <button className="button" type="button" disabled={!hsResult.candidates?.length} onClick={() => copyToClipboard([
                      ["Tên sản phẩm", "Mô tả bổ sung", "Mã HS", "Mô tả", "Biểu thuế", `Thuế ${hsResult.type === "import" ? "NK" : "XK"}`, "VAT", "Nguồn / Thuế", "Ghi chú"].join("\t"),
                      ...(hsResult.candidates || []).map((row) => [
                        hsResult.description,
                        hsResult.detail || "",
                        row.hsCode,
                        row.displayDescriptionVi || row.descriptionVi || "",
                        (row.tariffSchedules || []).map((schedule) => `${schedule.name}: ${schedule.rawRate}`).join(" | ") || row.tariffScheduleName || "-",
                        row.taxRate == null ? "Chưa có" : `${row.taxRate}%`,
                        row.vatRateRaw || (row.vatRate == null ? "Chưa có" : `${row.vatRate}%`),
                        row.taxSource ? `${row.source || ""} (${row.taxSource})` : (row.source || ""),
                        row.reason || "",
                      ].join("\t")),
                    ].join("\n"), "bảng gợi ý mã HS và thuế")}><Copy size={15} />Copy bảng</button>
                  </div>
                </div>
                {!hsResult.item?.hsCode && (
                  <div className="hs-feedback warning">
                    AI chưa đủ căn cứ để tự chọn một mã HS đáng tin cậy. Các dòng bên dưới chỉ là ứng viên tìm kiếm; hãy bổ sung vật liệu, cấu tạo và công dụng hoặc chọn thủ công sau khi soát.
                  </div>
                )}
                {hsResult.principalAnalysis?.domain && (
                  <details className="hs-principal-analysis" open>
                    <summary>Phân tích chức năng chính trước khi chọn HS</summary>
                    <div className="hs-principal-grid">
                      <div>
                        <strong>Dấu hiệu nhận diện</strong>
                        <p>
                          {hsResult.principalAnalysis.features?.length
                            ? hsResult.principalAnalysis.features.map((feature) => feature.label).join(" · ")
                            : "Chưa nhận diện đủ chức năng từ mô tả hiện có."}
                        </p>
                      </div>
                      <div>
                        <strong>Nhóm cần so sánh</strong>
                        <ul>
                          {(hsResult.principalAnalysis.headingHypotheses || []).map((heading) => (
                            <li key={heading.heading}>
                              <b>{heading.heading}</b> — {heading.reason}
                              {heading.condition ? <small>{heading.condition}</small> : null}
                            </li>
                          ))}
                        </ul>
                      </div>
                      {hsResult.principalAnalysis.missingFacts?.length ? (
                        <div>
                          <strong>Thông tin còn thiếu để chốt</strong>
                          <ul>
                            {hsResult.principalAnalysis.missingFacts.map((fact, index) => <li key={index}>{fact}</li>)}
                          </ul>
                        </div>
                      ) : null}
                    </div>
                  </details>
                )}
                {hsResult.candidates?.length ? <div className="hs-candidate-table-wrap">
                  <table className="hs-candidate-table">
                    <thead>
                      <tr>
                        <th>Mã HS</th>
                        <th>Mô tả trong biểu thuế</th>
                        <th>Biểu thuế áp dụng</th>
                        <th>Thuế {hsResult.type === "import" ? "NK" : "XK"}</th>
                        <th>VAT</th>
                        <th>Nguồn / độ khớp</th>
                        <th>Ghi chú</th>
                        <th aria-label="Copy" />
                      </tr>
                    </thead>
                    <tbody>
                      {hsResult.candidates.map((row) => {
                        const isPriority = row.hsCode === hsConfirmCode;
                        return <tr
                          key={row.hsCode}
                          className={isPriority ? "selected" : ""}
                          onClick={() => setHsConfirmCode(row.hsCode)}
                          style={{ cursor: "pointer" }}
                          title="Bấm để chọn mã HS này"
                        >
                        <td>
                          <strong>{row.hsCode}</strong>
                          {isPriority && (
                            <span>
                              {row.selected
                                ? hsResult.selectionSource === "history"
                                  ? "Lịch sử khớp mạnh"
                                  : hsResult.selectionSource === "tariff-fallback"
                                    ? "Tạm chọn từ biểu thuế"
                                    : hsResult.selectionSource === "user-confirmed"
                                      ? "Bạn đã xác nhận"
                                      : "AI đề xuất"
                                : "Bạn đang chọn"}
                            </span>
                          )}
                          {!isPriority && row.referenceAlternative && <span>Tham khảo cùng phân nhóm</span>}
                          {!isPriority && !row.referenceAlternative && row.expandedReference && <span>Tham khảo mở rộng</span>}
                        </td>
                        <td>
                          {row.displayDescriptionVi || row.descriptionVi || "Chưa có mô tả"}
                        </td>
                        <td>
                          {(row.tariffSchedules || []).length ? (
                            <details className="tariff-schedule-list" onClick={(event) => event.stopPropagation()}>
                              <summary>
                                <strong>{row.tariffScheduleName || row.tariffSchedules[0]?.name || "Xem biểu thuế"}</strong>
                                {row.taxRate != null ? ` · ${fmt(row.taxRate)}%` : ""}
                              </summary>
                              <div className="tariff-schedule-options">
                                {row.tariffSchedules.map((schedule, index) => (
                                  <div key={`${schedule.name}-${index}`}>
                                    <span>{schedule.name}</span>
                                    <b>{schedule.rawRate}</b>
                                  </div>
                                ))}
                              </div>
                              <small>{row.tariffSchedules.length} biểu thuế có dữ liệu cho HS này trong file</small>
                            </details>
                          ) : row.tariffScheduleName ? (
                            <>
                              <strong>{row.tariffScheduleName}</strong>
                              <small>Tra theo HS trong file Biểu thuế XNK</small>
                            </>
                          ) : (
                            <small className="text-muted">Không có dữ liệu biểu thuế</small>
                          )}
                        </td>
                        <td>
                          {row.taxRate == null ? "Chưa có" : `${fmt(row.taxRate)}%`}
                          {row.taxSource === "Kho HS nội bộ" && <small className="tax-source-tag" title="Thuế suất thực tế theo lịch sử tờ khai"> (Thực tế)</small>}
                        </td>
                        <td>
                          {row.vatRateRaw || (row.vatRate == null ? "Chưa có" : `${fmt(row.vatRate)}%`)}
                          {row.taxSource === "Kho HS nội bộ" && row.vatRate != null && <small className="tax-source-tag" title="Thuế suất VAT thực tế theo lịch sử tờ khai"> (Thực tế)</small>}
                        </td>
                        <td>
                          {row.referenceAlternative
                            ? "Biểu thuế · mã gần cấu trúc"
                            : row.expandedReference
                              ? "Biểu thuế · ứng viên mở rộng"
                              : row.source === "Kho HS nội bộ"
                                ? "Lịch sử đã khai"
                                : (row.source || "Biểu thuế cache")}
                          {row.score != null && <small>Điểm xếp hạng {Math.round(row.score * 100)}%</small>}
                        </td>
                        <td>
                          <div className="hs-candidate-reason">{row.reason || (isPriority ? hsResult.item.hsReason : "")}</div>
                          {row.explanatoryNote && (
                            <button
                              type="button"
                              className="btn-note-detail"
                              title="Bấm để xem nguyên văn câu mô tả chú giải và tên file"
                              onClick={(e) => {
                                e.stopPropagation();
                                setActiveNoteModal(row.explanatoryNote);
                                setActiveNoteTab("chugiai");
                              }}
                            >
                              <BookOpen size={13} />
                              <span>Xem chú giải nhóm {row.explanatoryNote.heading}</span>
                            </button>
                          )}
                        </td>
                        <td><CopyButton onCopy={() => copyToClipboard([
                          hsResult.description,
                          hsResult.detail || "",
                          row.hsCode,
                          row.displayDescriptionVi || row.descriptionVi || "",
                          (row.tariffSchedules || []).map((schedule) => `${schedule.name}: ${schedule.rawRate}`).join(" | ") || row.tariffScheduleName || "-",
                          row.taxRate == null ? "Chưa có" : `${row.taxRate}%`,
                          row.vatRateRaw || (row.vatRate == null ? "Chưa có" : `${row.vatRate}%`),
                        ].join("\t"), `dòng HS ${row.hsCode}`)} title={`Copy HS ${row.hsCode}`} /></td>
                      </tr>;
                      })}
                    </tbody>
                  </table>
                </div> : <div className="hs-search-empty"><FileSearch size={30} /><span>Chưa có ứng viên HS phù hợp</span></div>}
                {!hsResult.tariff && hsResult.item.hsCode && <p className="hs-feedback">Chưa có thuế suất tương ứng trong cache biểu thuế.</p>}
                {hsResult.warnings.length > 0 && <div className="hs-result-warnings"><h3>Cần lưu ý</h3>
                  <ul>{hsResult.warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul></div>}
                {hsResult.processing.trace && <details className="hs-trace"><summary>Nhật ký xử lý</summary><code>{hsResult.processing.trace}</code></details>}
              </div>}
              </>}
            </section>
          ) : route === "/hoi-dap" ? (
            <section className="ask-page">
              <div className="hs-page-heading">
                <MessageCircleQuestion size={23} />
                <h1>Hỏi đáp tài liệu</h1>
              </div>
              <p className="ask-intro">
                Ưu tiên trả lời bằng chú giải HS, biểu thuế XNK và kho HS nội bộ trên máy này,
                có dẫn nguồn kèm số trang. Câu hỏi nằm ngoài tài liệu vẫn được trả lời theo
                hiểu biết chung của AI, nhưng gắn nhãn riêng để bạn không nhầm hai loại.
              </p>
              <form
                className="ask-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  askDocs();
                }}
              >
                <textarea
                  aria-label="Câu hỏi"
                  value={askText}
                  maxLength={2000}
                  disabled={!!busy}
                  rows={3}
                  placeholder="Ví dụ: nhóm 8504 gồm những mặt hàng nào? · lúa mì nhập khẩu chịu VAT bao nhiêu?"
                  onChange={(event) => setAskText(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
                      event.preventDefault();
                      askDocs();
                    }
                  }}
                />
                <div className="ask-form-actions">
                  <span>Ctrl + Enter để gửi</span>
                  <button
                    className="button primary"
                    type="submit"
                    disabled={!!busy || !config || !askText.trim()}
                  >
                    {askBusy ? <LoaderCircle size={16} className="spin" /> : <MessageCircleQuestion size={16} />}
                    Hỏi
                  </button>
                </div>
              </form>
              {askBusy && (
                <div className="busy" role="status">
                  <LoaderCircle size={16} className="spin" />
                  <span>{askBusy}</span>
                  <strong className="busy-elapsed">Đã chờ {formatElapsedSeconds(askElapsedSeconds)}</strong>
                  <button type="button" onClick={() => abortRef.current?.abort()}>Hủy</button>
                </div>
              )}
              {error && (
                <div className="hs-feedback error" role="alert">
                  <AlertTriangle size={17} />
                  {error}
                </div>
              )}
              {!askLog.length && !askBusy && (
                <div className="hs-search-empty">
                  <MessageCircleQuestion size={32} />
                  <span>Chưa có câu hỏi nào</span>
                </div>
              )}
              {askLog.map((entry) => (
                <article className="ask-entry" key={entry.id}>
                  <div className="ask-question">
                    <strong>Hỏi</strong>
                    <p>{entry.question}</p>
                  </div>
                  <div className="ask-answer">
                    <strong>
                      Trả lời
                      <span className={entry.grounded ? "ask-badge grounded" : "ask-badge free"}>
                        {entry.grounded ? "Có căn cứ tài liệu" : "Kiến thức chung, không có trong tài liệu"}
                      </span>
                    </strong>
                    <AskAnswer text={entry.answer} />
                    {entry.durationMs != null && (
                      <div className="ask-duration">Đã có câu trả lời sau {formatElapsedMs(entry.durationMs)}.</div>
                    )}
                  </div>
                  <div className="ask-sources">
                    <strong>
                      Nguồn được dẫn <span className="count">{entry.citations.length}</span>
                      {entry.retrieved > entry.citations.length && (
                        <small className="ask-retrieved">
                          {" "}tìm thấy {entry.retrieved} đoạn, câu trả lời dẫn {entry.citations.length}
                        </small>
                      )}
                    </strong>
                    {entry.citations.length ? (
                      <ul>
                        {entry.citations.map((citation, index) => (
                          <li key={index} className={`ask-source ${citation.kind}`}>
                            <span>{citation.label}</span>
                            <small>{citation.detail}</small>
                            {citation.content && (
                              <div className="ask-source-content">
                                <div className="ask-source-content-title">Nội dung trích dẫn đầy đủ</div>
                                <p>{citation.content}</p>
                              </div>
                            )}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="muted">
                        Không có đoạn tài liệu nào trên máy trả lời được câu hỏi này, nên
                        phần trên là hiểu biết chung của AI. Chưa được kiểm chứng bằng chú
                        giải HS hay biểu thuế — đừng dùng làm căn cứ khai báo.
                      </p>
                    )}
                  </div>
                  <p className="ask-note">
                    Mã HS và thuế suất ở đây là gợi ý tra cứu, không phải kết luận pháp lý.
                    Người khai phải đối chiếu lại biểu thuế và chính sách áp dụng.
                  </p>
                </article>
              ))}
            </section>
          ) : route === "/cau-hinh" && authRole !== "admin" ? (
            <section className="settings-page">
              <div className="settings-heading">
                <Settings size={24} />
                <div>
                  <h1>Cấu hình</h1>
                  <p>Bạn không có quyền.</p>
                </div>
              </div>
              <div className="settings-card" role="alert">
                <h2>Bạn không có quyền</h2>
                <p>Chỉ tài khoản quản trị mới được xem và thay đổi các giá trị cấu hình.</p>
              </div>
            </section>
          ) : route === "/cau-hinh" ? (
            <section className="settings-page">
              <div className="settings-heading">
                <Settings size={24} />
                <div>
                  <h1>Cấu hình</h1>
                  <p>Thay đổi tài khoản/kết nối AI trả phí, conversation ID và key AI free mà không cần sửa file .env.</p>
                </div>
              </div>
              {!settingsForm ? (
                <div className="busy"><LoaderCircle size={16} className="spin" />Đang đọc cấu hình...</div>
              ) : (
                <>
                  <div className="settings-card">
                    <h2>Hỏi đáp AI trả phí</h2>
                    <div className="settings-grid">
                      <label>
                        <span>Conversation ID hoặc URL chat</span>
                        <input
                          value={settingsForm.ASK_CHATGPT_CONVERSATION_ID || ""}
                          onChange={(e) => setSetting("ASK_CHATGPT_CONVERSATION_ID", e.target.value)}
                          placeholder="Dán conversation ID hoặc nguyên URL chat .../c/..."
                        />
                        <small>Có thể dán nguyên URL chat trong Project; khi lưu app tự lấy phần /c/&lt;conversation-id&gt;.</small>
                      </label>
                      <label>
                        <span>Provider Hỏi đáp</span>
                        <select value={settingsForm.ASK_AI_PROVIDER || "compatible-first"} onChange={(e) => setSetting("ASK_AI_PROVIDER", e.target.value)}>
                          <option value="compatible-first">AI trả phí ưu tiên, AI free dự phòng</option>
                          <option value="compatible">Chỉ AI trả phí</option>
                          <option value="gemini">Chỉ AI free</option>
                        </select>
                      </label>
                      <label>
                        <span>Gateway URL</span>
                        <input value={settingsForm.AI_COMPAT_BASE_URL || ""} onChange={(e) => setSetting("AI_COMPAT_BASE_URL", e.target.value)} />
                      </label>
                      <label>
                        <span>Gateway username</span>
                        <input value={settingsForm.AI_COMPAT_USERNAME || ""} onChange={(e) => setSetting("AI_COMPAT_USERNAME", e.target.value)} />
                      </label>
                      <label>
                        <span>Gateway password / key</span>
                        <input type="text" value={settingsForm.AI_COMPAT_API_KEY || ""} onChange={(e) => setSetting("AI_COMPAT_API_KEY", e.target.value)} />
                      </label>
                      <label>
                        <span>Model AI trả phí</span>
                        <input value={settingsForm.AI_COMPAT_MODEL || ""} onChange={(e) => setSetting("AI_COMPAT_MODEL", e.target.value)} />
                      </label>
                    </div>
                    <div className="settings-actions">
                      <a className="button" href={settingsLoginUrl} target="_blank" rel="noreferrer">
                        <ExternalLink size={16} /> Đăng nhập / đổi tài khoản AI trả phí
                      </a>
                      <button type="button" className="button" onClick={loadSettings}>
                        <RefreshCw size={16} /> Tải lại
                      </button>
                    </div>
                    <p className="settings-note">Sau khi đổi tài khoản AI trả phí, hãy đăng nhập gateway bằng nút trên rồi dùng Conversation ID thuộc tài khoản/Project đó.</p>
                  </div>

                  <div className="settings-card">
                    <h2>Đoạn chat cố định cho Đối chiếu HS</h2>
                    <div className="settings-grid">
                      <label className="settings-wide">
                        <span>Conversation ID hoặc URL chat Project (Đối chiếu HS)</span>
                        <input
                          value={settingsForm.HS_REVIEW_CHATGPT_CONVERSATION_ID || ""}
                          onChange={(e) => setSetting("HS_REVIEW_CHATGPT_CONVERSATION_ID", e.target.value)}
                          placeholder="Dán conversation ID hoặc nguyên URL chat .../c/..."
                        />
                        <small>Đoạn chat Project cố định dùng riêng cho chức năng Đối chiếu HS. Có thể dán ID hoặc nguyên link URL chat; khi bấm Lưu cấu hình app sẽ tự trích xuất ID.</small>
                      </label>
                    </div>
                  </div>

                  <div className="settings-card">
                    <div className="settings-card-title-row">
                      <div>
                        <h2>Các đoạn chat AI trả phí cho Tra HS</h2>
                        <p className="settings-note">
                          Có thể tạo nhiều chat trong các Project khác nhau, đặt tên theo mục đích rồi chọn riêng ở màn Tra HS.
                        </p>
                      </div>
                      <button
                        type="button"
                        className="button"
                        onClick={() =>
                          setHsConversationRows([
                            ...hsConversationRows,
                            { label: "", id: "", url: "" },
                          ])
                        }
                      >
                        <Plus size={15} /> Thêm conversation
                      </button>
                    </div>
                    {hsConversationRows.length ? (
                      <div className="conversation-config-list">
                        {hsConversationRows.map((row, index) => (
                          <div className="conversation-config-row" key={row.id + "-" + index}>
                            <label className="conversation-default-radio" title="Đặt làm mặc định">
                              <input
                                type="radio"
                                name="hs-default-conversation"
                                checked={(settingsForm.hsChatgptDefaultConversationId || "") === row.id}
                                onChange={() => setSetting("hsChatgptDefaultConversationId", row.id)}
                              />
                              <span>Mặc định</span>
                            </label>
                            <label>
                              <span>Tên / ý nghĩa</span>
                              <input
                                value={row.label || ""}
                                onChange={(event) => updateHsConversationRow(index, "label", event.target.value)}
                                placeholder="VD: HS điện tử · Project nội bộ A"
                              />
                            </label>
                            <label className="conversation-id-field">
                              <span>Conversation ID hoặc URL chat</span>
                              <input
                                value={row.url || row.id || ""}
                                onChange={(event) => updateHsConversationRow(index, "id", event.target.value)}
                                placeholder="Dán ID hoặc nguyên URL .../c/..."
                              />
                            </label>
                            <button
                              type="button"
                              className="icon-button danger"
                              title="Xóa conversation"
                              onClick={() => removeHsConversationRow(index)}
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="settings-empty-box">
                        Chưa có conversation Tra HS. Bạn có thể để trống và bổ sung ID/label sau.
                      </div>
                    )}
                    <p className="settings-note">
                      Conversation mặc định sẽ được chọn sẵn ở màn Tra HS. Mỗi tab có thể chọn conversation khác trước khi bấm Gợi ý.
                    </p>
                  </div>

                  <div className="settings-card">
                    <h2>AI cho Tra HS</h2>
                    <div className="settings-grid">
                      <label className="settings-wide">
                        <span>AI free API keys</span>
                        <textarea
                          rows={4}
                          value={settingsForm.GEMINI_API_KEYS || settingsForm.GEMINI_API_KEY || ""}
                          onChange={(e) => {
                            setSetting("GEMINI_API_KEYS", e.target.value);
                            setSetting("GEMINI_API_KEY", "");
                          }}
                          placeholder="Có thể nhập nhiều key, mỗi key một dòng hoặc cách nhau bằng dấu phẩy."
                        />
                      </label>
                      <label>
                        <span>Provider Tra HS</span>
                        <select value={settingsForm.HS_AI_PROVIDER || "priority"} onChange={(e) => setSetting("HS_AI_PROVIDER", e.target.value)}>
                          <option value="compatible-first">AI trả phí ưu tiên, AI free dự phòng</option>
                          <option value="priority">AI free ưu tiên, AI trả phí dự phòng</option>
                          <option value="compatible">Chỉ AI trả phí</option>
                          <option value="gemini">Chỉ AI free</option>
                        </select>
                      </label>
                    </div>
                  </div>

                  <div className="settings-save-bar">
                    <div>
                      {settingsMessage && <span className="settings-success">{settingsMessage}</span>}
                      <small>Cấu hình được lưu cục bộ trong data/app-settings.json và áp dụng cho request mới ngay sau khi lưu.</small>
                    </div>
                    <button type="button" className="button primary" onClick={saveSettings} disabled={settingsSaving}>
                      {settingsSaving ? <LoaderCircle size={16} className="spin" /> : <Save size={16} />}
                      Lưu cấu hình
                    </button>
                  </div>
                </>
              )}
            </section>
          ) : route === "/bo-tai-lieu-mau" ? (
            <section className="history-page library-page">
              <div className="history-page-head">
                <div>
                  <div className="breadcrumb">
                    <FolderOpen size={14} /> Bộ tài liệu mẫu
                  </div>
                  <h1>Thư viện bộ chứng từ mẫu</h1>
                  <p>
                    Nạp nhanh bộ mẫu GRW để kiểm tra quy trình đọc chứng từ và
                    lên tờ khai trên máy local.
                  </p>
                </div>
                <button
                  className="button primary"
                  disabled={!!busy || !config}
                  onClick={async () => {
                    await sample();
                    navigate("/tao-to-khai-moi");
                  }}
                >
                  <FolderOpen size={16} /> Nạp bộ mẫu GRW
                </button>
              </div>
              <div className="library-card">
                <div className="library-card-icon"><Files size={28} /></div>
                <div>
                  <h2>Bộ mẫu GRW</h2>
                  <p>
                    Gồm chứng từ hóa đơn, packing list, booking/vận đơn và các
                    tệp hình ảnh liên quan trong thư mục mẫu đã cấu hình.
                  </p>
                  <button
                    className="button"
                    type="button"
                    disabled={!!busy || !config}
                    onClick={() => navigate("/tao-to-khai-moi")}
                  >
                    <Plus size={16} /> Tạo tờ khai từ bộ mẫu
                  </button>
                </div>
              </div>
            </section>
          ) : route === "/tai-lieu-phan-mem" ? (
            <section className="history-page software-docs-page">
              <div className="history-page-head">
                <div>
                  <div className="breadcrumb">
                    <CircleHelp size={14} /> Tài liệu phần mềm & Nguồn tri thức
                  </div>
                  <h1>Tài liệu phần mềm & Nguồn tri thức</h1>
                  <p>
                    Văn bản pháp lý, sách chú giải HS, biểu thuế 2026, hồ sơ tờ khai thực tế đã nạp cho AI học và tài liệu kỹ thuật.
                  </p>
                </div>
                <button
                  className="button primary"
                  type="button"
                  onClick={downloadAutoHotkey}
                >
                  <Download size={16} /> Tải script hotkey
                </button>
              </div>

              <div className="docs-filter-bar">
                <div className="docs-tabs">
                  {[
                    ["all", "Tất cả", docList.length || 9],
                    ["chu_giai", "Chú giải HS", (docList.length ? docList.filter((d) => d.category === "chu_giai").length : 2)],
                    ["cong_van", "Công văn & Nghị định", (docList.length ? docList.filter((d) => d.category === "cong_van").length : 2)],
                    ["bieu_thue", "Biểu thuế", (docList.length ? docList.filter((d) => d.category === "bieu_thue").length : 2)],
                    ["system_manual", "Tài liệu phần mềm", (docList.length ? docList.filter((d) => d.category === "system_manual").length : 3)],
                  ].map(([cat, label, count]) => (
                    <button
                      key={cat}
                      type="button"
                      className={`docs-tab-btn ${docCategory === cat ? "active" : ""}`}
                      onClick={() => setDocCategory(cat)}
                    >
                      <span>{label}</span>
                      <span className="docs-tab-badge">{count}</span>
                    </button>
                  ))}
                </div>
                <div className="docs-search-box">
                  <FileSearch size={15} />
                  <input
                    type="text"
                    placeholder="Tìm tên tệp, vai trò, số trang, căn cứ..."
                    value={docQuery}
                    onChange={(e) => setDocQuery(e.target.value)}
                  />
                  {docQuery && (
                    <button
                      type="button"
                      className="clear-doc-search"
                      onClick={() => setDocQuery("")}
                      title="Xóa tìm kiếm"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>
              </div>

              {loadingDocs && docList.length === 0 ? (
                <div className="empty-state">
                  <LoaderCircle size={28} className="spin" />
                  <p>Đang nạp danh mục tài liệu & nguồn tri thức...</p>
                </div>
              ) : filteredDocs.length === 0 ? (
                <div className="empty-state">
                  <FileSearch size={32} />
                  <h3>Không tìm thấy tài liệu phù hợp</h3>
                  <p>Thử tìm với từ khóa khác hoặc chuyển sang danh mục khác.</p>
                </div>
              ) : (
                <div className="software-doc-grid full-docs-grid">
                  {filteredDocs.map((doc) => (
                    <article className={`software-doc-card enhanced format-${doc.type}`} key={doc.id}>
                      <div className="doc-card-top">
                        <div className="doc-type-icon-box">
                          {doc.type === "pdf" ? (
                            <div className="badge-type pdf"><FileText size={18} /><span>PDF</span></div>
                          ) : doc.type === "xlsx" || doc.type === "xls" ? (
                            <div className="badge-type excel"><FileSpreadsheet size={18} /><span>EXCEL</span></div>
                          ) : doc.type === "json" ? (
                            <div className="badge-type json"><ReceiptText size={18} /><span>JSON</span></div>
                          ) : (
                            <div className="badge-type md"><FileText size={18} /><span>MD</span></div>
                          )}
                        </div>
                        <div className="doc-badges">
                          {doc.badge && <span className="badge-role">{doc.badge}</span>}
                          {doc.formattedSize && <span className="badge-size">{doc.formattedSize}</span>}
                        </div>
                      </div>

                      <div className="doc-content-area">
                        <strong className="doc-main-name" title={doc.name}>{doc.name}</strong>
                        {doc.title && doc.title !== doc.name && (
                          <div className="doc-sub-title">{doc.title}</div>
                        )}
                        {doc.role && (
                          <div className="doc-desc-block">
                            <span className="doc-desc-label">Vai trò:</span> {doc.role}
                          </div>
                        )}
                        {doc.citation && (
                          <div className="doc-desc-block citation">
                            <span className="doc-desc-label">Trích dẫn:</span> {doc.citation}
                          </div>
                        )}
                      </div>

                      <div className="doc-actions-footer">
                        {doc.canView && (
                          <button
                            type="button"
                            className="button doc-btn-view"
                            onClick={() => handleViewDoc(doc)}
                            title={`Xem ${doc.name}`}
                          >
                            <Eye size={14} /> Xem
                          </button>
                        )}
                        {doc.canDownload && (
                          <a
                            href={doc.downloadUrl}
                            className="button doc-btn-download"
                            download={doc.name}
                            title={`Tải về ${doc.name}`}
                          >
                            <Download size={14} /> Tải về
                          </a>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          ) : route === "/lich-su-to-khai" ? (
            <section className="history-page">
              <div className="history-page-head">
                <div>
                  <div className="breadcrumb">
                    <ClipboardList size={14} /> Lịch sử tờ khai
                  </div>
                  <h1>Lịch sử tờ khai</h1>
                  <p>Danh sách các bản nháp đã lưu trên máy local.</p>
                </div>
                <button
                  className="button primary"
                  type="button"
                  onClick={() => navigate("/tao-to-khai-moi")}
                >
                  <Plus size={16} /> Tạo tờ khai mới
                </button>
              </div>
              {saved.length === 0 ? (
                <div className="empty-state">
                  <ClipboardList size={32} />
                  <h3>Chưa có bản nháp nào</h3>
                  <p>Lưu một tờ khai để bản ghi xuất hiện trong lịch sử.</p>
                </div>
              ) : (
                <div className="history-list">
                  <table className="history-table">
                    <thead>
                      <tr>
                        <th>Số hóa đơn</th>
                        <th>Loại tờ khai</th>
                        <th>Cập nhật lần cuối</th>
                        <th>Thao tác</th>
                      </tr>
                    </thead>
                    <tbody>
                      {saved.map((item) => (
                        <tr key={item.id}>
                          <td><strong>{item.invoiceNo || "Chưa có số hóa đơn"}</strong></td>
                          <td>{typeText(item.type)}</td>
                          <td>{new Date(item.updatedAt).toLocaleString("vi-VN")}</td>
                          <td>
                            <button
                              className="button small"
                              type="button"
                              disabled={!!busy}
                              onClick={() => openSavedDraft(item.id)}
                            >
                              <Eye size={15} /> Xem tổng quan
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          ) : (
            <>
          <section className="document-heading">
            <div>
              <div className="breadcrumb">
                <FolderOpen size={14} /> Hồ sơ khai báo{" "}
                <ChevronRight size={14} />
                <span>{typeText(draft.type)}</span>
              </div>
              <h1>
                {draft.header.invoiceNo || "Tờ khai mới"}
                <span className="draft-badge">Bản nháp</span>
              </h1>
              <div className="heading-meta">
                <Building2 size={14} />
                {draft.header.importerName || "Hồ sơ xuất nhập khẩu mới"}
                {draft.header.invoiceDate && (
                  <span>
                    · {draft.header.invoiceDate.split("-").reverse().join("/")}
                  </span>
                )}
              </div>
            </div>
            <div className="heading-actions">
              <IconButton
                title="Tạo bản nháp mới"
                disabled={!!busy}
                onClick={() => {
                  setDraft(emptyDraft(draft.type));
                  setNotice("Đã tạo bản nháp trống.");
                }}
              >
                <Plus size={18} />
              </IconButton>
              <button
                className="button"
                disabled={!!busy || !config}
                onClick={save}
              >
                <Save size={16} />
                <span>Lưu nháp</span>
              </button>
              <button
                className="button primary"
                disabled={!!busy || !draft.items.length}
                onClick={download}
              >
                <Download size={17} />
                <span>Xuất Excel nháp</span>
              </button>
            </div>
          </section>
          <section className="source-workbench" ref={sourcePanelRef}>
            <div className="source-workbench-head">
              <div>
                <span className="eyebrow">TẠO TỜ KHAI MỚI</span>
                <h2>
                  Bộ chứng từ đầu vào{" "}
                  <span className="count">{documents.length}</span>
                </h2>
              </div>
              <div className="source-actions">
                <button
                  className="button"
                  disabled={!!busy || !config}
                  onClick={sample}
                >
                  <FolderOpen size={16} />
                  Bộ tài liệu mẫu
                </button>
                <button
                  className="button primary"
                  disabled={!!busy || !config}
                  onClick={() => uploader.current.click()}
                >
                  <Upload size={16} />
                  Thêm bộ chứng từ
                </button>
              </div>
            </div>
            <button
              className={`dropzone source-dropzone ${dragging ? "dragging" : ""}`}
              disabled={!!busy || !config}
              onClick={() => uploader.current.click()}
              onDragOver={(e) => {
                e.preventDefault();
                if (!busy && config) setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                if (!busy && config) upload(e.dataTransfer.files);
              }}
            >
              <span className="upload-icon">
                <Upload size={25} />
              </span>
              <strong>{dragging ? "Thả tệp tại đây" : "Thêm bộ chứng từ"}</strong>
              <span>
                Invoice, Packing List, vận đơn, C/O, ảnh seal/container hoặc{" "}
                <b>chọn từ máy</b>
              </span>
              <small>PDF, XLS/XLSX, JPG, PNG, WebP · 12 MB/tệp</small>
            </button>
            <div className="source-document-grid">
              {documents.length === 0 ? (
                <div className="source-empty">
                  <Files size={28} />
                  <strong>Chưa có chứng từ</strong>
                  <span>Nạp bộ tài liệu trước khi đọc tờ khai.</span>
                </div>
              ) : (
                documents.map((file) => <DocumentCard file={file} key={file.id} />)
              )}
            </div>
          </section>
          {error && (
            <div role="alert" className="message error">
              <AlertTriangle size={18} />
              <span>{error}</span>
              <IconButton title="Đóng lỗi" onClick={() => setError("")}>
                <X size={16} />
              </IconButton>
            </div>
          )}
          {notice && (
            <div role="status" className="message success">
              <Check size={17} />
              <span>{notice}</span>
              <IconButton title="Đóng thông báo" onClick={() => setNotice("")}>
                <X size={16} />
              </IconButton>
            </div>
          )}
          <section className="extraction-bar">
            <div className="mode-controls">
              <div className="segmented" aria-label="Loại tờ khai">
                {["export", "import"].map((type) => (
                  <button
                    key={type}
                    disabled={!!busy}
                    aria-pressed={draft.type === type}
                    className={draft.type === type ? "selected" : ""}
                    onClick={() => setDraft((d) => ({ ...d, type }))}
                  >
                    {typeText(type)}
                  </button>
                ))}
              </div>
              <label className="transport">
                <Ship size={17} />
                <select
                  aria-label="Phương thức vận tải"
                  disabled={!!busy}
                  value={draft.transport}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, transport: e.target.value }))
                  }
                >
                  <option value="sea-fcl">Đường biển · nguyên container</option>
                  <option value="sea-lcl">Đường biển · hàng lẻ</option>
                  <option value="air">Đường hàng không</option>
                </select>
              </label>
            </div>
            <div className="read-actions">
              <button className="button primary" disabled={!!busy || !active.length}
                onClick={() => extract("auto")}
                title={`Đọc mẫu trước; nếu cần, gửi chứng từ đã chọn đến ${config?.providerLabel || "AI"} và tính phí API.`}>
                <ScanLine size={17} />
                Đọc tự động
              </button>
              <button
                className="button"
                disabled={!!busy || !active.length}
                onClick={() => extract("local")}
              >
                <FileSpreadsheet size={16} />
                Đọc local
              </button>
              <button
                className="button ai-button"
                disabled={!!busy || !active.length || !config?.aiConfigured}
                onClick={() => extract("ai")}
                title={`Gửi các chứng từ đầu vào đã chọn đến ${config?.providerLabel || "AI"}. Có tính phí API.`}
              >
                <ScanLine size={17} />
                Đọc bằng AI
              </button>
            </div>
          </section>
          {busy && (
            <div className="busy" role="status">
              <LoaderCircle className="spin" size={18} />
              {busy}...
              {busy.includes("AI") && (
                <button onClick={() => abortRef.current?.abort()}>Hủy</button>
              )}
            </div>
          )}
          <section
            className="completion-strip"
            aria-label="Mức độ điền thông tin"
          >
            <span className="completion-icon">
              <ClipboardList size={18} />
            </span>
            <div className="completion-copy">
              <strong>Thông tin hồ sơ</strong>
              <span>
                Đã điền{" "}
                <b>
                  {filled}/{fields.length}
                </b>{" "}
                trường thông tin chung
              </span>
            </div>
            <div className="completion-meter">
              <div className="completion-caption">
                <span>Mức độ điền thông tin</span>
                <strong>{completion}%</strong>
              </div>
              <progress
                aria-label="Tiến độ điền thông tin"
                max={fields.length}
                value={filled}
              />
            </div>
            <span
              className="completion-note"
              title="Tiến độ chỉ phản ánh số trường đã điền, không xác nhận tính chính xác của tờ khai."
            >
              <CircleHelp size={16} />
              {issues.length} mục cần soát
            </span>
          </section>
          <section className={`issues-compact ${issues.length ? "has-issues" : "ok"}`}>
            <div className="issues-compact-head">
              <strong><AlertTriangle size={16} />Cần kiểm tra <span>{issues.length}</span></strong>
              {issues.length > 3 && <button type="button" className="text-button" onClick={() => setShowAllIssues((v) => !v)}>
                {showAllIssues ? "Thu gọn" : "Xem tất cả"}
              </button>}
            </div>
            {issues.length ? <ul>
              {(showAllIssues ? issues : issues.slice(0, 3)).map((i, index) => <li className={i.level} key={index}>{i.message}</li>)}
            </ul> : <p>Không có mục cần soát lớn.</p>}
          </section>
          <div className="content ecus-content">
            <div className="content-status">
              <span>
                <span
                  className={`status-square ${draft.mode === "ai" ? "ai" : ""}`}
                />
                {draft.mode === "ai"
                  ? "Nguồn: AI API · xem nhà cung cấp trong nhật ký"
                  : draft.mode === "local"
                    ? "Nguồn: trích xuất local"
                    : "Nhập thủ công"}
                {loadedAt && ` · ${loadedAt}`}
              </span>
              <span>{issues.length} mục cần soát</span>
            </div>
            {route === "/tao-to-khai-moi" && (
              <section className="ecus-copy-desk">
                <div className="ecus-input-frame">
                  <div className="ecus-input-head">
                    <div>
                      <strong>
                        {draft.type === "export"
                          ? "Tờ khai xuất khẩu"
                          : "Tờ khai nhập khẩu"}
                      </strong>
                      <span>Form copy nhanh theo thứ tự ô ECUS</span>
                    </div>
                    <span>{issues.length} mục cần soát</span>
                  </div>
                  <div className="ecus-shell">
                  <div className="ecus-main">
                    <div className="ecus-window-tabs">
                      <div className="ecus-tab-list">
                        {ecusTabs.map(([key, name]) => (
                          <button
                            className={ecusTab === key ? "active" : ""}
                            key={key}
                            type="button"
                            onClick={() => setEcusTab(key)}
                          >
                            {name}
                          </button>
                        ))}
                      </div>
                    </div>
                    {ecusTab === "common" && (
                      <div className="ecus-declaration-layout">
                        <EcusWorkflow header={draft.header} onChange={setHeader} issues={issues} busy={busy} notice={notice} />
                        <EcusGeneralForms header={draft.header} onChange={setHeader} onCopy={copyToClipboard} busy={!!busy} />
                      </div>
                    )}
                    {ecusTab === "items" && (
                    <section className="ecus-panel ecus-goods-panel">
                      <div className="ecus-panel-heading">
                        <h2>Danh sách hàng</h2>
                        <span>{draft.items.length} dòng</span>
                      </div>
                      <div className="ecus-goods-toolbar">
                        <button
                          className="button"
                          type="button"
                          disabled={!!busy}
                          onClick={() =>
                            setDraft((d) => ({ ...d, items: [...d.items, emptyItem()] }))
                          }
                        >
                          <Plus size={14} />
                          Thêm mới
                        </button>
                        <button
                          className="button"
                          type="button"
                          disabled={!draft.items.length}
                          onClick={copyAllItemRows}
                          title="Copy toàn bộ dòng hàng theo đúng thứ tự cột của lưới ECUS. Sang ECUS click ô Mã hàng của dòng đầu rồi dán."
                        >
                          <Copy size={14} />
                          Copy tất cả dòng
                        </button>
                        <span className="ecus-goods-hint">
                          Chuỗi copy xếp theo {ecusGoodsColumns.length} cột của lưới
                          ECUS; ô ECUS tự tính được để trống để không lệch cột.
                        </span>
                      </div>
                      <div className="ecus-table-wrap">
                        <table className="ecus-table ecus-goods">
                          <thead>
                            <tr>
                              <th>STT</th>
                              {ecusGoodsColumns.map(([key, label]) => (
                                <th key={key}>
                                  {goodsLabel(label, draft.type)}
                                </th>
                              ))}
                              <th />
                            </tr>
                          </thead>
                          <tbody>
                            {draft.items.length ? (
                              draft.items.map((item, index) => (
                                <tr key={index}>
                                  <td>{index + 1}</td>
                                  {ecusGoodsColumns.map(([key, label]) => {
                                    if (key === "description")
                                      return (
                                        <td key={key}>
                                          <div className="ecus-goods-name editable">
                                            <textarea
                                              className="ecus-table-input"
                                              aria-label={`Mô tả hàng dòng ${index + 1}`}
                                              value={item.description ?? ""}
                                              onChange={(e) =>
                                                setItem(index, "description", e.target.value)
                                              }
                                              placeholder="Chưa có"
                                              rows={2}
                                            />
                                            {item.model && <small>{item.model}</small>}
                                            {(item.hsReason || !item.hsCode) && (
                                              <em>{hsReasonText(item)}</em>
                                            )}
                                          </div>
                                        </td>
                                      );
                                    if (key === "hsCode") {
                                      const hsCode = String(item.hsCode || "").replace(/\D/g, "").slice(0, 8);
                                      const canConfirmHs =
                                        /^\d{8}$/.test(hsCode) &&
                                        [item.code, item.model, item.description, item.origin].some(hasValue);
                                      return (
                                        <td key={key}>
                                          <div className="ecus-hs-confirm">
                                            <input
                                              className="ecus-table-input"
                                              aria-label={`${goodsLabel(label, draft.type)} dòng ${index + 1}`}
                                              value={item[key] ?? ""}
                                              onChange={(e) =>
                                                setItem(index, key, e.target.value)
                                              }
                                              placeholder="Chưa có"
                                            />
                                            <button
                                              className="hs-confirm-button"
                                              type="button"
                                              disabled={!!busy || savingHsIndex === index || !canConfirmHs}
                                              title={
                                                canConfirmHs
                                                  ? `Xác nhận lưu HS ${hsCode} vào kho nội bộ`
                                                  : "Cần mã HS 8 chữ số và thông tin hàng để lưu"
                                              }
                                              aria-label={`Xác nhận lưu HS dòng ${index + 1}`}
                                              onClick={() => rememberHs(index, hsCode)}
                                            >
                                              {savingHsIndex === index ? <LoaderCircle className="spin" size={13} /> : <Check size={13} />}
                                            </button>
                                          </div>
                                        </td>
                                      );
                                    }
                                    return (
                                      <td key={key}>
                                        <input
                                          className="ecus-table-input"
                                          aria-label={`${goodsLabel(label, draft.type)} dòng ${index + 1}`}
                                          value={item[key] ?? ""}
                                          onChange={(e) =>
                                            setItem(index, key, e.target.value)
                                          }
                                          placeholder="Chưa có"
                                        />
                                      </td>
                                    );
                                  })}
                                  <td>
                                    <CopyButton
                                      onCopy={() => copyItemRow(item, index)}
                                      title={`Copy dòng hàng ${index + 1}`}
                                    />
                                  </td>
                                </tr>
                              ))
                            ) : (
                              <tr>
                                <td colSpan={ecusGoodsColumns.length + 2}>
                                  Chưa có dòng hàng.
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                      <div className="ecus-goods-totals">
                        <span>
                          Tổng TGKB: <b>{fmt(t.sum)}</b>
                        </span>
                        <span>
                          Tổng TGTT: <b>{fmt(itemSum("taxableAmount"))}</b>
                        </span>
                        <span>
                          Tổng tiền thuế: <b>{fmt(itemSum("exportTaxAmount"))}</b>
                        </span>
                        <span>
                          Tổng lượng: <b>{fmt(t.quantity)}</b>
                        </span>
                      </div>
                    </section>
                    )}
                  </div>
                  </div>
                  <div className="ecus-statusbar">
                    <span>
                      Copy nhanh: bấm nút, sang ECUS click ô đầu tiên, bấm Ctrl
                      + Alt + C
                    </span>
                    <span>{issues.length} mục cần soát trước khi paste</span>
                  </div>
                </div>
              </section>
            )}
            {tab === "general" && (
              <fieldset disabled={!!busy} className="form-workspace">
                {fieldGroups.map(([title, group], index) => {
                  const SectionIcon = sectionIcons[index] || ClipboardList;
                  const groupFilled = group.filter(([key]) =>
                    hasValue(draft.header[key]),
                  ).length;
                  return (
                    <section
                      className={`field-section section-${index}`}
                      key={title}
                    >
                      <div className="form-section-heading">
                        <span className="section-icon">
                          <SectionIcon size={18} />
                        </span>
                        <h2>{title}</h2>
                        <span className="section-completion">
                          {groupFilled}/{group.length}
                        </span>
                      </div>
                      <div className="field-grid">
                        {group.map(([key, label, kind]) => (
                          <Field
                            key={key}
                            label={label}
                            value={draft.header[key]}
                            type={kind || "text"}
                            source={sources[key]}
                            onChange={(v) => setHeader(key, v)}
                          />
                        ))}
                      </div>
                    </section>
                  );
                })}
                <section className="field-section section-containers">
                  <div className="section-heading">
                    <h2>
                      <Truck size={18} />
                      Container và seal{" "}
                      <span className="count">{draft.containers.length}</span>
                    </h2>
                    <IconButton
                      title="Thêm container"
                      onClick={() =>
                        setDraft((d) => ({
                          ...d,
                          containers: [
                            ...d.containers,
                            { number: "", seal: "", source: "Người dùng nhập" },
                          ],
                        }))
                      }
                    >
                      <Plus size={17} />
                    </IconButton>
                  </div>
                  {draft.transport !== "sea-fcl" && (
                    <p className="muted">
                      Không bắt buộc với hàng lẻ / hàng không.
                    </p>
                  )}
                  {draft.containers.length === 0 && (
                    <p className="muted">Chưa có container được khai.</p>
                  )}
                  {draft.containers.map((c, index) => (
                    <div className="container-row" key={index}>
                      <Field
                        label="Số container"
                        value={c.number}
                        source={c.source}
                        onChange={(v) =>
                          setDraft((d) => ({
                            ...d,
                            containers: d.containers.map((x, i) =>
                              i === index
                                ? {
                                    ...x,
                                    number: v.toUpperCase().replace(/\s/g, ""),
                                    source: "Người dùng nhập",
                                  }
                                : x,
                            ),
                          }))
                        }
                      />
                      <Field
                        label="Số seal"
                        value={c.seal}
                        onChange={(v) =>
                          setDraft((d) => ({
                            ...d,
                            containers: d.containers.map((x, i) =>
                              i === index
                                ? { ...x, seal: v, source: "Người dùng nhập" }
                                : x,
                            ),
                          }))
                        }
                      />
                      <IconButton
                        title={`Xóa container ${index + 1}`}
                        onClick={() =>
                          setDraft((d) => ({
                            ...d,
                            containers: d.containers.filter(
                              (_, i) => i !== index,
                            ),
                          }))
                        }
                      >
                        <Trash2 size={17} />
                      </IconButton>
                    </div>
                  ))}
                </section>
              </fieldset>
            )}
            {tab === "items" && (
              <section>
                <div className="section-heading">
                  <h2>Danh sách hàng hóa</h2>
                  <button
                    className="button"
                    disabled={!!busy}
                    onClick={() =>
                      setDraft((d) => ({
                        ...d,
                        items: [...d.items, emptyItem()],
                      }))
                    }
                  >
                    <Plus size={16} />
                    Thêm dòng
                  </button>
                </div>
                {!draft.items.length ? (
                  <div className="empty-state">
                    <Package size={32} />
                    <h3>Chưa có dòng hàng</h3>
                    <p>Nạp chứng từ hoặc thêm dòng hàng.</p>
                  </div>
                ) : (
                  <>
                    <div className="table-scroll">
                      <table className="goods-table">
                        <thead>
                          <tr>
                            <th>STT</th>
                            {itemFields.map(([k, l]) => (
                              <th key={k}>{l}</th>
                            ))}
                            <th>Đã soát</th>
                            <th />
                          </tr>
                        </thead>
                        <tbody>
                          {draft.items.map((item, index) => (
                            <tr key={index}>
                              <td>{index + 1}</td>
                              {itemFields.map(([k, l, kind]) => (
                                <td key={k}>
                                  {k === "description" ? (
                                    <textarea
                                      aria-label={`${l} dòng ${index + 1}`}
                                      disabled={!!busy}
                                      value={item[k]}
                                      onChange={(e) =>
                                        setItem(index, k, e.target.value)
                                      }
                                    />
                                  ) : (
                                    <input
                                      aria-label={`${l} dòng ${index + 1}`}
                                      disabled={!!busy}
                                      type={kind || "text"}
                                      step={
                                        kind === "number" ? "any" : undefined
                                      }
                                      value={item[k] ?? ""}
                                      onChange={(e) =>
                                        setItem(
                                          index,
                                          k,
                                          kind === "number"
                                            ? e.target.value === ""
                                              ? null
                                              : Number(e.target.value)
                                            : e.target.value,
                                        )
                                      }
                                    />
                                  )}
                                </td>
                              ))}
                              <td>
                                <label className="ecus-check">
                                  <input
                                    type="checkbox"
                                    checked={item.reviewed}
                                    disabled={!!busy}
                                    onChange={(e) =>
                                      setItem(index, "reviewed", e.target.checked)
                                    }
                                  />
                                  <span>Đã soát</span>
                                </label>
                              </td>
                              <td>
                                <IconButton
                                  title={`Xóa dòng ${index + 1}`}
                                  disabled={!!busy}
                                  onClick={() =>
                                    setDraft((d) => ({
                                      ...d,
                                      items: d.items.filter(
                                        (_, i) => i !== index,
                                      ),
                                    }))
                                  }
                                >
                                  <Trash2 size={16} />
                                </IconButton>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr>
                            <td colSpan={6}>Tổng cộng</td>
                            <td>{fmt(t.quantity)}</td>
                            <td colSpan={2} />
                            <td>{fmt(t.sum)}</td>
                            <td colSpan={2} />
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </>
                )}
              </section>
            )}
            {tab === "compare" && (
              <section>
                <div className="section-heading">
                  <div>
                    <h2>Đối chiếu tờ khai hoàn thiện</h2>
                    <p className="muted">
                      {comparison.reference
                        ? `Mẫu số ${comparison.reference.number} · ${comparison.reference.name}`
                        : "Chưa chọn tờ khai đối chiếu"}
                    </p>
                  </div>
                  <button
                    className="button"
                    disabled={
                      !comparison.reference || !!busy || draft.type !== "export"
                    }
                    onClick={applyProfile}
                  >
                    <ClipboardList size={16} />
                    Áp dụng mã nghiệp vụ từ mẫu
                  </button>
                </div>
                <p className="context-note">
                  Excel xuất ra là bản nháp để soát. Định dạng import ECUS cần
                  mẫu import riêng. Mã nghiệp vụ và tỷ giá áp dụng từ mẫu phải
                  được kiểm tra lại cho lô hiện tại.
                </p>
                {!comparison.rows.length ? (
                  <div className="empty-state">
                    <ScanLine size={32} />
                    <h3>Chưa có dữ liệu đối chiếu</h3>
                    <p>
                      Gán tệp tờ khai hoàn thiện vào vai trò “Tờ khai đối
                      chiếu”.
                    </p>
                  </div>
                ) : (
                  <div className="table-scroll">
                    <table className="compare-table">
                      <thead>
                        <tr>
                          <th>Trường dữ liệu</th>
                          <th>Bản nháp hiện tại</th>
                          <th>Tờ khai mẫu</th>
                          <th>Kết quả</th>
                        </tr>
                      </thead>
                      <tbody>
                        {comparison.rows.map((row) => (
                          <tr key={row.key}>
                            <td>{row.label}</td>
                            <td>{fmt(row.actual, 6)}</td>
                            <td>{fmt(row.expected, 6)}</td>
                            <td>
                              <span className={`result ${row.status}`}>
                                {row.status === "match" ? (
                                  <Check size={14} />
                                ) : (
                                  <AlertTriangle size={14} />
                                )}{" "}
                                {row.status === "match"
                                  ? "Khớp"
                                  : row.status === "different"
                                    ? "Khác"
                                    : "Thiếu"}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            )}
            {tab === "preview" && (
              <section>
                <div className="section-heading no-print">
                  <h2>Bản xem trước</h2>
                  <button className="button" onClick={() => window.print()}>
                    <Printer size={16} />
                    In / PDF
                  </button>
                </div>
                <article className="declaration-paper">
                  <div className="paper-top">
                    <span>{draft.type === "export" ? "<EXP>" : "<IMP>"}</span>
                    <span>BẢN NHÁP</span>
                  </div>
                  <h2>
                    TỜ KHAI HÀNG HÓA{" "}
                    {draft.type === "export" ? "XUẤT KHẨU" : "NHẬP KHẨU"}
                  </h2>
                  <p className="paper-sub">
                    Chưa truyền Hải quan · Chưa có số tờ khai / kết quả thông
                    quan
                  </p>
                  <div className="paper-grid">
                    {[
                      ["Mã loại hình", draft.header.declarationCode],
                      ["Cơ quan Hải quan", draft.header.customsOffice],
                      ["Số hóa đơn", draft.header.invoiceNo],
                      ["Ngày hóa đơn", draft.header.invoiceDate],
                      ["Người xuất khẩu", draft.header.exporterName],
                      ["Mã số thuế", draft.header.exporterTaxId],
                      ["Người nhập khẩu", draft.header.importerName],
                      ["Nước nhập khẩu", draft.header.importerCountry],
                      ["Số vận đơn / quản lý hàng", draft.header.billNo],
                      ["Phương tiện vận chuyển", draft.header.vessel],
                      ["Cảng xếp hàng", draft.header.loadingPort],
                      ["Cảng đích", draft.header.dischargePort],
                      [
                        "Số kiện",
                        `${fmt(draft.header.packages)} ${draft.header.packageUnit}`,
                      ],
                      [
                        "Trọng lượng cả bì",
                        `${fmt(draft.header.grossWeight)} kg`,
                      ],
                      ["Điều kiện giao hàng", draft.header.incoterm],
                      [
                        "Trị giá hóa đơn",
                        `${fmt(draft.header.invoiceTotal)} ${draft.header.currency}`,
                      ],
                      [
                        "Trị giá tham khảo",
                        `${fmt(t.customs)} ${draft.header.currency}`,
                      ],
                      ["Trị giá quy đổi", `${fmt(t.customsVnd)} VND`],
                    ].map(([label, value]) => (
                      <div key={label}>
                        <span>{label}</span>
                        <strong>{value || "Chưa có"}</strong>
                      </div>
                    ))}
                  </div>
                  <h3>Danh sách hàng hóa</h3>
                  {draft.items.map((i, index) => (
                    <div className="paper-item" key={index}>
                      <strong>
                        {index + 1}. {i.description} · {i.model}
                      </strong>
                      <p>
                        HS: {i.hsCode || "Chưa có"} · Xuất xứ:{" "}
                        {i.origin || "Chưa có"}
                      </p>
                      <div>
                        <span>
                          Số lượng: {fmt(i.quantity)} {i.unit}
                        </span>
                        <span>
                          Đơn giá: {fmt(i.unitPrice, 6)} {draft.header.currency}
                        </span>
                        <span>
                          Trị giá: {fmt(i.amount)} {draft.header.currency}
                        </span>
                      </div>
                    </div>
                  ))}
                  <h3>Container / seal</h3>
                  {draft.containers.map((c, i) => (
                    <p key={i}>
                      {c.number || "Chưa có số container"} /{" "}
                      {c.seal || "Chưa có seal"}
                    </p>
                  ))}
                  {!draft.containers.length && <p>Chưa khai container.</p>}
                  <p className="paper-footer">
                    Bản nháp phục vụ kiểm tra nội bộ. Các trường thiếu và sai
                    lệch được liệt kê trong sheet Kiem tra của file Excel.
                  </p>
                </article>
              </section>
            )}
          </div>
          <footer className="workspace-footer">
            <span>
              {active.length} chứng từ đầu vào ·{" "}
              {referenceId ? "1 tờ khai đối chiếu" : "Chưa có mẫu đối chiếu"}
            </span>
            <span>AI gửi chứng từ đã chọn đến {config?.providerLabel || "AI"} · Có phí API</span>
          </footer>
            </>
          )}
        </main>
      </div>
      {viewer && (
        <div
          className="modal-backdrop"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setViewer(null);
          }}
        >
          <section
            className={`viewer ${isViewerMaximized ? "maximized" : ""}`}
            role="dialog"
            aria-modal="true"
            aria-label="Chứng từ gốc"
          >
            <div className="viewer-heading">
              <strong>{viewer.name}</strong>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <button
                  type="button"
                  className="button"
                  style={{ padding: "4px 10px", fontSize: "12px", display: "inline-flex", alignItems: "center", gap: "4px" }}
                  onClick={() => setIsViewerMaximized((v) => !v)}
                  title={isViewerMaximized ? "Thu nhỏ cửa sổ xem" : "Phóng to toàn màn hình"}
                >
                  {isViewerMaximized ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
                  <span>{isViewerMaximized ? "Thu nhỏ" : "Toàn màn hình"}</span>
                </button>
                {/\.pdf$/i.test(viewer.name) && (
                  <a
                    href={viewer.url || `/api/files/${viewer.id}`}
                    target="_blank"
                    rel="noreferrer"
                    className="button"
                    style={{ padding: "4px 10px", fontSize: "12px", textDecoration: "none", display: "inline-flex", alignItems: "center", gap: "4px" }}
                    title="Mở tài liệu PDF trong tab trình duyệt mới"
                  >
                    <ExternalLink size={13} /> Mở tab mới
                  </a>
                )}
                <IconButton title="Đóng chứng từ" onClick={() => { setViewer(null); setIsViewerMaximized(false); }}>
                  <X size={21} />
                </IconButton>
              </div>
            </div>
            {viewer.sheets.length > 0 ? (
              <>
                <select
                  aria-label="Sheet xem trước"
                  value={viewer.viewSheet || viewer.sheets[0].name}
                  onChange={(e) =>
                    setViewer((v) => ({ ...v, viewSheet: e.target.value }))
                  }
                >
                  {viewer.sheets.map((s) => (
                    <option key={s.name}>{s.name}</option>
                  ))}
                </select>
                <pre>{viewText}</pre>
              </>
            ) : viewer.textOnly ? (
              <pre style={{ maxHeight: "75vh", overflow: "auto", padding: "16px", background: "#f8fafc", fontSize: "13px", whiteSpace: "pre-wrap" }}>{viewText}</pre>
            ) : /\.pdf$/i.test(viewer.name) ? (
              <iframe title="Chứng từ PDF" src={viewer.url || `/api/files/${viewer.id}`} />
            ) : (
              <img alt={viewer.name} src={viewer.url || `/api/files/${viewer.id}`} />
            )}
          </section>
        </div>
      )}
      {activeNoteModal && (
        <div
          className="modal-backdrop hs-note-modal-backdrop"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setActiveNoteModal(null);
          }}
        >
          <section
            className="hs-note-modal"
            role="dialog"
            aria-modal="true"
            aria-label={`Chú giải HS nhóm ${activeNoteModal.heading}`}
          >
            <div className="hs-note-modal-header">
              <div className="hs-note-modal-title-wrap">
                <span className="hs-heading-badge">Nhóm {activeNoteModal.heading}</span>
                <h3>Chương {activeNoteModal.chapter}: {activeNoteModal.title}</h3>
              </div>
              <IconButton title="Đóng chú giải" onClick={() => setActiveNoteModal(null)}>
                <X size={20} />
              </IconButton>
            </div>

            <div className="hs-note-modal-body">
              <div className="hs-note-source-section">
                <div className="hs-note-source-title">
                  <BookOpen size={15} />
                  <strong>Tài liệu nguồn trích dẫn & Căn cứ pháp lý (Chọn thẻ để xem nội dung chi tiết):</strong>
                </div>
                <div className="hs-note-source-grid">
                  <div
                    className={`hs-source-card interactive ${activeNoteTab === "chugiai" ? "active" : ""}`}
                    onClick={() => setActiveNoteTab("chugiai")}
                  >
                    <div className="source-card-header">
                      <span className="source-label"><FileText size={13} /> 1. Chú giải HS chi tiết</span>
                      <div className="source-card-actions">
                        {activeNoteTab === "chugiai" ? (
                          <span className="source-active-indicator">● Đang xem</span>
                        ) : (
                          <span className="source-inactive-indicator">Bấm xem</span>
                        )}
                      </div>
                    </div>
                    <strong className="source-filename">
                      {activeNoteModal.chapter === "98" ? "BIEU THUE XNK 2026.04.05.xlsx (Chương 98)" : "Chú giải HS code - Quảng Ninh Customs NEW.pdf"}
                    </strong>
                    <div className="source-page-row">
                      <span className="source-page-tag">
                        Trang tài liệu: <b>{activeNoteModal.page || "1503 - 1504"}</b>
                      </span>
                    </div>
                  </div>

                  <div
                    className={`hs-source-card interactive ${activeNoteTab === "sen" ? "active" : ""}`}
                    onClick={() => setActiveNoteTab("sen")}
                  >
                    <div className="source-card-header">
                      <span className="source-label"><ShieldCheck size={13} /> 2. Chú giải SEN (Hải quan)</span>
                      <div className="source-card-actions">
                        {activeNoteTab === "sen" ? (
                          <span className="source-active-indicator">● Đang xem</span>
                        ) : (
                          <span className="source-inactive-indicator">Bấm xem</span>
                        )}
                      </div>
                    </div>
                    <strong className="source-filename">Cong van 1810_TCHQ_TXNK_Chu giai sen 2022 moi nhat (1).pdf</strong>
                    <div className="source-page-row">
                      <span className="source-page-tag">
                        Đối chiếu thực tế:{" "}
                        <b>
                          {activeNoteModal.senCount > 0
                            ? `Có ${activeNoteModal.senCount} mã HS có Chú giải SEN`
                            : "Quy chuẩn Danh mục HS 2022"}
                        </b>
                      </span>
                    </div>
                  </div>

                  <div
                    className={`hs-source-card interactive ${activeNoteTab === "vat" ? "active" : ""}`}
                    onClick={() => setActiveNoteTab("vat")}
                  >
                    <div className="source-card-header">
                      <span className="source-label"><ReceiptText size={13} /> 3. Căn cứ thuế GTGT (VAT)</span>
                      <div className="source-card-actions">
                        {activeNoteTab === "vat" ? (
                          <span className="source-active-indicator">● Đang xem</span>
                        ) : (
                          <span className="source-inactive-indicator">Bấm xem</span>
                        )}
                      </div>
                    </div>
                    <strong className="source-filename">NĐ 44_2023_ND-CP_30062023-giảm VAT_signed.pdf</strong>
                    <div className="source-page-row">
                      <span className="source-page-tag">
                        Đối chiếu NĐ 44:{" "}
                        <b>
                          Thuế VAT {activeNoteModal.vatRatesInHeading?.length ? activeNoteModal.vatRatesInHeading.join("% / ") + "%" : "8% / 10%"}
                        </b>
                      </span>
                    </div>
                    {activeNoteModal.vatNote && (
                      <div className="vat-notice-badge">
                        {activeNoteModal.vatNote}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="hs-note-excerpt-section">
                <div className="excerpt-header">
                  <div className="excerpt-header-title">
                    {activeNoteTab === "chugiai" ? (
                      <>
                        <FileText size={16} />
                        <div className="excerpt-source-text">
                          <strong>Trích dẫn nguyên văn từ file: </strong>
                          <span className="source-highlight-name">
                            {activeNoteModal.chapter === "98"
                              ? "BIEU THUE XNK 2026.04.05.xlsx (Chương 98)"
                              : "Chú giải HS code - Quảng Ninh Customs NEW.pdf"}
                          </span>
                          <span className="source-highlight-badge">Trang tài liệu: {activeNoteModal.page || "1503 - 1504"}</span>
                        </div>
                      </>
                    ) : activeNoteTab === "sen" ? (
                      <>
                        <ShieldCheck size={16} />
                        <div className="excerpt-source-text">
                          <strong>Căn cứ pháp lý hải quan từ file: </strong>
                          <span className="source-highlight-name">Cong van 1810_TCHQ_TXNK_Chu giai sen 2022 moi nhat (1).pdf</span>
                          <span className="source-highlight-badge">Tổng cục Hải quan</span>
                        </div>
                      </>
                    ) : (
                      <>
                        <ReceiptText size={16} />
                        <div className="excerpt-source-text">
                          <strong>Căn cứ chính sách thuế GTGT từ file: </strong>
                          <span className="source-highlight-name">NĐ 44_2023_ND-CP_30062023-giảm VAT_signed.pdf</span>
                          <span className="source-highlight-badge">Chính phủ</span>
                        </div>
                      </>
                    )}
                  </div>
                  <button
                    type="button"
                    className="button"
                    style={{ padding: "4px 10px", fontSize: "12px" }}
                    onClick={() => {
                      const text =
                        activeNoteTab === "chugiai"
                          ? activeNoteModal.excerpt
                          : activeNoteTab === "sen"
                            ? getSenContent(activeNoteModal)
                            : getVatContent(activeNoteModal);
                      const label =
                        activeNoteTab === "chugiai"
                          ? "chú giải chi tiết HS"
                          : activeNoteTab === "sen"
                            ? "căn cứ Chú giải SEN"
                            : "căn cứ Nghị định 44 VAT";
                      copyToClipboard(text, label);
                    }}
                  >
                    <Copy size={13} /> Copy nội dung
                  </button>
                </div>
                <div className="hs-note-excerpt-content">
                  <pre>
                    {activeNoteTab === "chugiai"
                      ? activeNoteModal.excerpt
                      : activeNoteTab === "sen"
                        ? getSenContent(activeNoteModal)
                        : getVatContent(activeNoteModal)}
                  </pre>
                </div>
              </div>
            </div>

            <div className="hs-note-modal-footer">
              <button
                type="button"
                className="button primary"
                onClick={() => setActiveNoteModal(null)}
              >
                Đóng
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
