import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { SUPPORTED_LOCALES } from "../src/shared/i18n/types.ts";

const scriptPath = fileURLToPath(import.meta.url);
const defaultProjectRoot = path.resolve(path.dirname(scriptPath), "..");

const localizedProductTerms = {
  en: ["Broken links", "Isolated files"],
  "zh-CN": ["无效链接", "孤立文件"],
  "zh-TW": ["無效連結", "孤立檔案"],
  ja: ["無効なリンク", "孤立ファイル"],
  ko: ["깨진 링크", "고립된 파일"],
  de: ["Defekte Links", "Isolierte Dateien"],
  fr: ["Liens rompus", "Fichiers isolés"],
  es: ["Enlaces rotos", "Archivos aislados"],
  "pt-BR": ["Links quebrados", "Arquivos isolados"],
  ru: ["Неработающие ссылки", "Изолированные файлы"],
  vi: ["Liên kết hỏng", "Tệp cô lập"],
  ar: ["الروابط المعطّلة", "الملفات المنعزلة"],
};

// Confirm key user-facing safety statements survive across every translation.
// These excerpts are exact language-specific meanings, not just generic keywords.
const connectionWarningByLocale = {
  en: "Exclude matching links from connection analysis (advanced)",
  "zh-CN": "原本有有效连接的文件也可能显示为孤立",
  "zh-TW": "原本有連結的檔案也可能顯示為孤立",
  ja: "接続分析から一致するリンクを除外",
  ko: "연결 분석에서 일치하는 링크를 제외",
  de: "Ausschließen passender Links aus der Verbindungsanalyse",
  fr: "exclut les liens correspondants de l’analyse des connexions",
  es: "excluir enlaces coincidentes del análisis de conexiones",
  "pt-BR": "excluir links correspondentes da análise de conexões",
  ru: "исключения подходящих ссылок из анализа связей",
  vi: "loại các liên kết khớp khỏi phép tính kết nối",
  ar: "لاستبعاد الروابط المطابقة من",
};

function readmeLocale(filePath) {
  return filePath === "README.md" ? "en" : path.basename(filePath).slice("README.".length, -".md".length);
}
const config = {
  repository: "ZHYX91/obsidian-link-integrity",
  languages: [
    {
      label: "English",
      path: "README.md",
      sections: [
        "Requirements and compatibility",
        "Installation",
        "Usage",
        "Screenshots",
        "Features",
        "Settings",
        "Limitations",
        "Privacy and security",
        "Development",
        "Support",
        "License",
      ],
    },
    {
      label: "简体中文",
      path: "docs/i18n/README.zh-CN.md",
      sections: [
        "使用要求与兼容性",
        "安装",
        "使用",
        "界面截图",
        "功能特性",
        "设置",
        "限制",
        "隐私与安全",
        "开发",
        "支持",
        "许可证",
      ],
    },
    {
      label: "繁體中文",
      path: "docs/i18n/README.zh-TW.md",
      sections: [
        "使用需求與相容性",
        "安裝",
        "使用",
        "介面截圖",
        "功能特性",
        "設定",
        "限制",
        "隱私與安全",
        "開發",
        "支援",
        "授權",
      ],
    },
    {
      label: "Deutsch",
      path: "docs/i18n/README.de.md",
      sections: [
        "Anforderungen und Kompatibilität",
        "Installation",
        "Verwendung",
        "Bildschirmfotos",
        "Funktionen",
        "Einstellungen",
        "Einschränkungen",
        "Datenschutz und Sicherheit",
        "Entwicklung",
        "Support",
        "Lizenz",
      ],
    },
    {
      label: "Français",
      path: "docs/i18n/README.fr.md",
      sections: [
        "Prérequis et compatibilité",
        "Installation",
        "Utilisation",
        "Captures d’écran",
        "Fonctionnalités",
        "Paramètres",
        "Limitations",
        "Confidentialité et sécurité",
        "Développement",
        "Assistance",
        "Licence",
      ],
    },
    {
      label: "Русский",
      path: "docs/i18n/README.ru.md",
      sections: [
        "Требования и совместимость",
        "Установка",
        "Использование",
        "Снимки экрана",
        "Возможности",
        "Настройки",
        "Ограничения",
        "Конфиденциальность и безопасность",
        "Разработка",
        "Поддержка",
        "Лицензия",
      ],
    },
    {
      label: "Português (Brasil)",
      path: "docs/i18n/README.pt-BR.md",
      sections: [
        "Requisitos e compatibilidade",
        "Instalação",
        "Uso",
        "Capturas de tela",
        "Recursos",
        "Configurações",
        "Limitações",
        "Privacidade e segurança",
        "Desenvolvimento",
        "Suporte",
        "Licença",
      ],
    },
    {
      label: "日本語",
      path: "docs/i18n/README.ja.md",
      sections: [
        "要件と互換性",
        "インストール",
        "使い方",
        "スクリーンショット",
        "機能",
        "設定",
        "制限",
        "プライバシーとセキュリティ",
        "開発",
        "サポート",
        "ライセンス",
      ],
    },
    {
      label: "한국어",
      path: "docs/i18n/README.ko.md",
      sections: [
        "요구 사항 및 호환성",
        "설치",
        "사용법",
        "스크린샷",
        "기능",
        "설정",
        "제한 사항",
        "개인정보 보호 및 보안",
        "개발",
        "지원",
        "라이선스",
      ],
    },
    {
      label: "Español",
      path: "docs/i18n/README.es.md",
      sections: [
        "Requisitos y compatibilidad",
        "Instalación",
        "Uso",
        "Capturas de pantalla",
        "Funciones",
        "Ajustes",
        "Limitaciones",
        "Privacidad y seguridad",
        "Desarrollo",
        "Soporte",
        "Licencia",
      ],
    },
    {
      label: "Tiếng Việt",
      path: "docs/i18n/README.vi.md",
      sections: [
        "Yêu cầu và khả năng tương thích",
        "Cài đặt",
        "Cách dùng",
        "Ảnh chụp màn hình",
        "Tính năng",
        "Tùy chọn",
        "Giới hạn",
        "Quyền riêng tư và bảo mật",
        "Phát triển",
        "Hỗ trợ",
        "Giấy phép",
      ],
    },
    {
      label: "العربية",
      path: "docs/i18n/README.ar.md",
      sections: [
        "المتطلبات والتوافق",
        "التثبيت",
        "الاستخدام",
        "لقطات الشاشة",
        "الميزات",
        "الإعدادات",
        "القيود",
        "الخصوصية والأمان",
        "التطوير",
        "الدعم",
        "الترخيص",
      ],
    },
  ],
  requiredTokens: [
    "https://github.com/ZHYX91/obsidian-link-integrity/releases/latest",
    "`main.js`",
    "`manifest.json`",
    "`styles.css`",
    "`data.json`",
  ],
};

const forbiddenPublicJargon = new Map([
  ["README.md", [
    ["occurrence", /\boccurrence\b/iu],
    ["projection", /\bprojection\b/iu],
    ["graph edge", /\bgraph edges?\b/iu],
    ["baseline", /\bbaseline\b/iu],
    ["subpath", /\bsubpath\b/iu],
  ]],
  ["docs/i18n/README.zh-CN.md", [
    ["投影", /投影/u], ["图边", /图边/u], ["子路径", /子路径/u], ["occurrence", /\boccurrence\b/iu],
  ]],
  ["docs/i18n/README.zh-TW.md", [
    ["投影", /投影/u], ["圖邊", /圖邊/u], ["子路徑", /子路徑/u], ["occurrence", /\boccurrence\b/iu],
  ]],
  ["docs/i18n/README.de.md", [
    ["Graphkante", /Graphkanten?/iu], ["Unterpfad", /Unterpfad/iu],
  ]],
  ["docs/i18n/README.fr.md", [
    ["arête", /arêtes?/iu], ["sous-chemin", /sous-chemin/iu], ["projection", /projection/iu],
  ]],
  ["docs/i18n/README.ru.md", [
    ["рёбра графа", /р[её]бр(?:о|а) графа/iu], ["подпуть", /подпут/iu],
  ]],
  ["docs/i18n/README.pt-BR.md", [
    ["aresta", /arestas?/iu], ["subcaminho", /subcaminho/iu], ["projeção", /projeç/iu],
    ["arquivos de arquivo", /arquivos de arquivo/iu],
  ]],
  ["docs/i18n/README.ja.md", [
    ["グラフ辺", /グラフ辺/u], ["サブパス", /サブパス/u], ["投影", /投影/u],
  ]],
  ["docs/i18n/README.ko.md", [
    ["그래프 간선", /그래프 간선/u], ["하위 경로", /하위 경로/u], ["프로젝션", /프로젝션/u],
  ]],
  ["docs/i18n/README.es.md", [
    ["arista", /aristas?/iu], ["subtrayecto", /subtrayecto/iu], ["proyección", /proyecci[oó]n/iu],
    ["archivos de archivo", /archivos de archivo/iu],
  ]],
  ["docs/i18n/README.vi.md", [
    ["cạnh đồ thị", /cạnh (?:giả|đồ thị)/iu], ["đường dẫn con", /đường dẫn con/iu], ["phép chiếu", /phép chiếu/iu],
  ]],
]);

const ignoredDirectories = new Set([".git", "coverage", "dist", "node_modules", "release"]);
const normalizePath = (filePath) => filePath.split(path.sep).join("/");

config.languages.sort((left, right) =>
  SUPPORTED_LOCALES.indexOf(readmeLocale(left.path)) - SUPPORTED_LOCALES.indexOf(readmeLocale(right.path)),
);

function expectedNavigation(filePath) {
  return config.languages
    .map(({ label, path: targetPath }) => {
      const target = filePath === "README.md"
        ? `https://github.com/${config.repository}/blob/main/${targetPath}`
        : path.posix.relative(path.posix.dirname(filePath), targetPath);
      return `[${label}](${target})`;
    })
    .join(" · ");
}

function stripCodeFences(source) {
  return source.replace(/^```[^\n]*\n[\s\S]*?^```\s*$/gmu, "");
}

function collectTargets(source) {
  const targets = [];
  const visibleSource = stripCodeFences(source);
  for (const match of visibleSource.matchAll(/(!?)\[[^\]]*\]\((<[^>]+>|[^)\s]+)(?:\s+["'][^)]*)?\)/gu)) {
    targets.push({ kind: match[1] === "!" ? "image" : "link", target: match[2] });
  }
  for (const match of visibleSource.matchAll(/<img\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/giu)) {
    targets.push({ kind: "image", target: match[1] });
  }
  return targets;
}

function decodeTarget(rawTarget, filePath, errors) {
  const withoutWrapper = rawTarget.replace(/^<|>$/gu, "");
  try {
    return decodeURIComponent(withoutWrapper.split("#", 1)[0].split("?", 1)[0]);
  } catch {
    errors.push(`${filePath} contains an invalid encoded target: ${rawTarget}`);
    return null;
  }
}

function validateRepositoryPath(projectRoot, filePath, rawTarget, repositoryPath, errors) {
  const absoluteTarget = path.resolve(projectRoot, repositoryPath);
  const relativeTarget = path.relative(projectRoot, absoluteTarget);
  if (relativeTarget.startsWith("..") || path.isAbsolute(relativeTarget)) {
    errors.push(`${filePath} contains a repository target outside the repository: ${rawTarget}`);
  } else if (!existsSync(absoluteTarget)) {
    errors.push(`${filePath} contains a missing repository target: ${rawTarget}`);
  }
}

function classifyRepositoryUrl(rawTarget) {
  let url;
  try {
    url = new URL(rawTarget);
  } catch {
    return null;
  }
  const blobPrefix = `/${config.repository}/blob/main/`;
  const rawPrefix = `/${config.repository}/main/`;
  if (url.hostname === "github.com" && url.pathname.startsWith(blobPrefix)) {
    return { kind: "blob", path: url.pathname.slice(blobPrefix.length) };
  }
  if (url.hostname === "raw.githubusercontent.com" && url.pathname.startsWith(rawPrefix)) {
    return { kind: "raw", path: url.pathname.slice(rawPrefix.length) };
  }
  return null;
}

function validateTargets(projectRoot, filePath, source, errors) {
  const isRoot = filePath === "README.md";
  for (const { kind, target: rawTarget } of collectTargets(source)) {
    if (rawTarget.startsWith("#")) {
      continue;
    }
    const repositoryUrl = classifyRepositoryUrl(rawTarget);
    if (repositoryUrl) {
      if (!isRoot) {
        errors.push(`${filePath} must use a relative target for repository content: ${rawTarget}`);
        continue;
      }
      if (kind === "image" && repositoryUrl.kind !== "raw") {
        errors.push(`${filePath} must use raw.githubusercontent.com for repository images: ${rawTarget}`);
      }
      if (kind === "link" && repositoryUrl.kind !== "blob") {
        errors.push(`${filePath} must use github.com blob/main for repository documents: ${rawTarget}`);
      }
      const decoded = decodeTarget(repositoryUrl.path, filePath, errors);
      if (decoded) {
        validateRepositoryPath(projectRoot, filePath, rawTarget, decoded, errors);
      }
      continue;
    }
    if (/^[a-z][a-z0-9+.-]*:/iu.test(rawTarget)) {
      continue;
    }
    const decoded = decodeTarget(rawTarget, filePath, errors);
    if (!decoded) {
      continue;
    }
    if (isRoot) {
      errors.push(`${filePath} must use a canonical absolute GitHub target for repository content: ${rawTarget}`);
      continue;
    }
    const repositoryPath = path.resolve(path.dirname(path.resolve(projectRoot, filePath)), decoded);
    const relativePath = path.relative(projectRoot, repositoryPath);
    if (relativePath.startsWith("..") || path.isAbsolute(relativePath)) {
      errors.push(`${filePath} contains a relative target outside the repository: ${rawTarget}`);
    } else if (!existsSync(repositoryPath)) {
      errors.push(`${filePath} contains a missing relative target: ${rawTarget}`);
    }
  }
}

function listLocalizedReadmes(projectRoot, directory, result = []) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!ignoredDirectories.has(entry.name)) {
        listLocalizedReadmes(projectRoot, path.join(directory, entry.name), result);
      }
      continue;
    }
    if (entry.isFile() && /^README[._-][A-Za-z0-9].*\.md$/u.test(entry.name)) {
      result.push(normalizePath(path.relative(projectRoot, path.join(directory, entry.name))));
    }
  }
  return result;
}

export function checkReadmeI18n(projectRoot = defaultProjectRoot) {
  const errors = [];
  const manifest = JSON.parse(readFileSync(path.join(projectRoot, "manifest.json"), "utf8"));
  const translatedReadmes = config.languages.slice(1).map(({ path: filePath }) => filePath);
  const actualTranslatedReadmes = readdirSync(path.join(projectRoot, "docs/i18n"), { withFileTypes: true })
    .filter((entry) => entry.isFile() && /^README.*\.md$/u.test(entry.name))
    .map((entry) => entry.name)
    .sort();
  const expectedTranslatedReadmes = translatedReadmes.map((filePath) => path.basename(filePath)).sort();
  if (JSON.stringify(actualTranslatedReadmes) !== JSON.stringify(expectedTranslatedReadmes)) {
    errors.push(`docs/i18n README set must be exactly: ${expectedTranslatedReadmes.join(", ")}`);
  }

  for (const language of config.languages) {
    const filePath = language.path;
    const absolutePath = path.join(projectRoot, filePath);
    if (!existsSync(absolutePath)) {
      errors.push(`Missing README file: ${filePath}`);
      continue;
    }
    const source = readFileSync(absolutePath, "utf8").replace(/^\uFEFF/u, "");
    const lines = source.split(/\r\n|\n|\r/u);
    if (lines[0] !== `# ${manifest.name}`) {
      errors.push(`${filePath} must start with the canonical title: # ${manifest.name}`);
    }
    const navigation = expectedNavigation(filePath);
    if (lines[1] !== "" || lines[2] !== navigation || lines[3] !== "") {
      errors.push(`${filePath} must place its canonical language navigation after the title`);
    }
    const actualSections = [...source.matchAll(/^## (.+)$/gmu)].map((match) => match[1].trim());
    if (JSON.stringify(actualSections) !== JSON.stringify(language.sections)) {
      errors.push(`${filePath} must use the configured H2 section order`);
    }
    for (const token of config.requiredTokens) {
      if (!source.includes(token)) {
        errors.push(`${filePath} is missing required README contract token: ${token}`);
      }
    }
    for (const productToken of localizedProductTerms[readmeLocale(filePath)]) {
      if (!source.includes(productToken)) {
        errors.push(`${filePath} is missing required product term: ${productToken}`);
      }
    }
    const localeId = readmeLocale(filePath);
    if (!source.includes(connectionWarningByLocale[localeId])) {
      errors.push(`${filePath} lacks the warning that advanced rules can change connection counts`);
    }
    if (["[[B]]", "[[B#Plan]]", "[[Missing]]"].some((link) => !source.includes(link))) {
      errors.push(`${filePath} must distinguish no incoming links from isolation with actual examples`);
    }
    if (!source.includes("Android") || !source.includes("iOS")) {
      errors.push(`${filePath} must distinguish mobile support from formal acceptance scope`);
    }
    if (/Orphan files|孤儿文件/iu.test(source)) {
      errors.push(`${filePath} contains retired orphan-file terminology`);
    }
    if (/FakeLink/iu.test(source)) {
      errors.push(`${filePath} exposes an implementation-only FakeLink term`);
    }
    for (const [label, pattern] of forbiddenPublicJargon.get(filePath) ?? []) {
      if (pattern.test(source)) {
        errors.push(`${filePath} contains internal public-facing jargon: ${label}`);
      }
    }
    validateTargets(projectRoot, filePath, source, errors);
  }

  const allowed = new Set(translatedReadmes);
  for (const readmePath of listLocalizedReadmes(projectRoot, projectRoot).sort()) {
    if (!allowed.has(readmePath)) {
      errors.push(`Localized README is outside the configured layout: ${readmePath}`);
    }
  }
  return errors;
}

if (process.argv[1] && path.resolve(process.argv[1]) === scriptPath) {
  const errors = checkReadmeI18n();
  if (errors.length > 0) {
    console.error("README i18n contract failed:");
    for (const error of errors) {
      console.error(`- ${error}`);
    }
    process.exitCode = 1;
  } else {
    console.log(`README i18n contract passed: ${config.languages.length} public README files.`);
  }
}
