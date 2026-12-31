export interface SourceSectionChunk {
    title: string;
    content: string;
}

const CHAPTER_HEADING_RE = /^(?:Chương|Chapter|Phần|Bài|CHƯƠNG|CHAPTER)\s+\d+(?:[^\n]{0,100})$/;
const MARKDOWN_HEADING_RE = /^#{1,3}\s+\S[^\n]{0,100}$/;
const SUBSECTION_HEADING_RE = /^\d+\.\d+(?:\.\d+)*\.?\s+[A-ZÀ-Ỹ][^\n]{1,90}$/;
const TOP_LEVEL_ACADEMIC_RE = /^(?:[1-9]\d?)\s+[A-ZÀ-Ỹ][A-Za-zÀ-ỹ0-9'’\-:,?&\s]{2,80}$/;
const STANDARD_PAPER_HEADING_RE = /^(?:Abstract|Introduction|Background|Related Work|Methodology|Evaluation|Discussion|Conclusion|Conclusions|Acknowledgments|Acknowledgements|References|Appendix(?:\s+[A-Z0-9][^\n]{0,60})?|Lời nói đầu|Tóm tắt|Mở đầu|Kết luận|Tài liệu tham khảo)$/i;
const DOTTED_SINGLE_HEADING_RE = /^(?:[1-9]\d?)\.\s+[A-ZÀ-Ỹ][A-Za-zÀ-ỹ0-9'’\-:,?&\s]{2,65}$/;
const ROMAN_HEADING_RE = /^[IVXLCDM]{1,5}\.\s+[A-ZÀ-Ỹ][A-Za-zÀ-ỹ0-9'’\-:,?&\s]{2,70}$/;

const DISALLOWED_HEADING_CHARS_RE = /[=<>\[\]{};§]|(?:\b(?:Figure|Table|Algorithm|Listing|Eq\.|Equation)\s+\d)/i;

function isCleanHeadingLine(line: string, maxWords: number): boolean {
    const trimmed = line.trim();
    if (!trimmed || trimmed.length > 95) return false;
    if (/[.;,]$/.test(trimmed)) return false;
    if (DISALLOWED_HEADING_CHARS_RE.test(trimmed)) return false;
    if (/\(/.test(trimmed)) return false;
    const words = trimmed.split(/\s+/);
    return words.length >= 1 && words.length <= maxWords;
}

function splitByLineIndices(lines: string[], headingIndices: number[]): SourceSectionChunk[] {
    const sections: SourceSectionChunk[] = [];
    if (headingIndices.length === 0) return sections;

    if (headingIndices[0] > 0) {
        const preamble = lines.slice(0, headingIndices[0]).join("\n").trim();
        if (preamble.length >= 40) {
            const firstLine = preamble.split(/\r?\n/)[0]?.trim() || "Tổng quan";
            sections.push({ title: firstLine.slice(0, 120), content: preamble });
        }
    }

    for (let i = 0; i < headingIndices.length; i++) {
        const start = headingIndices[i];
        const end = i + 1 < headingIndices.length ? headingIndices[i + 1] : lines.length;
        const body = lines.slice(start, end).join("\n").trim();
        if (!body) continue;
        const rawTitle = lines[start].trim().replace(/^#{1,3}\s+/, "");
        sections.push({
            title: rawTitle.slice(0, 120),
            content: body,
        });
    }

    return sections;
}

function splitByParagraphBudget(extractedText: string): SourceSectionChunk[] {
    const paragraphs = extractedText.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
    const chunks: string[] = [];
    let current = "";

    for (const para of paragraphs) {
        if (current && current.length + para.length + 2 > 1500) {
            chunks.push(current);
            current = "";
        }
        if (para.length > 1500) {
            if (current) {
                chunks.push(current);
                current = "";
            }
            let cursor = 0;
            while (cursor < para.length) {
                let end = Math.min(cursor + 1500, para.length);
                if (end < para.length) {
                    const dot = para.lastIndexOf(". ", end);
                    if (dot > cursor + 600) end = dot + 1;
                }
                const slice = para.slice(cursor, end).trim();
                if (slice) chunks.push(slice);
                cursor = end;
            }
        } else {
            current = current ? `${current}\n\n${para}` : para;
        }
    }
    if (current) chunks.push(current);

    return chunks.map((content, idx) => {
        const firstLine = content.split(/\r?\n/)[0]?.trim() || content.slice(0, 70);
        return {
            title: (firstLine || `Mục ${idx + 1}`).slice(0, 120),
            content,
        };
    });
}

/**
 * Split extracted document text into clean sections for TOC + RAG chunks.
 * Distinguishes real headings (chapters, Markdown, academic sections 1 / 5.1)
 * from numbered list items inside figures/proofs (e.g. "1. Reply false if...").
 */
export function splitSourceText(extractedText: string): SourceSectionChunk[] {
    const normalized = extractedText.replace(/\r\n/g, "\n").trim();
    if (!normalized) return [];

    const lines = normalized.split("\n");

    // 1. Explicit Chapter / Chương / Phần / Bài headings
    const chapterIdx: number[] = [];
    for (let i = 0; i < lines.length; i++) {
        if (CHAPTER_HEADING_RE.test(lines[i].trim())) chapterIdx.push(i);
    }
    if (chapterIdx.length >= 2) {
        return splitByLineIndices(lines, chapterIdx);
    }

    // 2. Markdown headings (#, ##, ###)
    const mdIdx: number[] = [];
    for (let i = 0; i < lines.length; i++) {
        if (MARKDOWN_HEADING_RE.test(lines[i].trim())) mdIdx.push(i);
    }
    if (mdIdx.length >= 2) {
        return splitByLineIndices(lines, mdIdx);
    }

    // 3. Academic / technical paper headings ("Abstract", "1 Introduction", "5.1 Raft basics", "References")
    const academicIdx: number[] = [];
    let hasNumberedAcademic = 0;
    for (let i = 0; i < lines.length; i++) {
        const trimmed = lines[i].trim();
        if (!trimmed) continue;
        if (STANDARD_PAPER_HEADING_RE.test(trimmed)) {
            academicIdx.push(i);
            continue;
        }
        if (SUBSECTION_HEADING_RE.test(trimmed) && isCleanHeadingLine(trimmed, 12)) {
            academicIdx.push(i);
            hasNumberedAcademic++;
            continue;
        }
        if (TOP_LEVEL_ACADEMIC_RE.test(trimmed) && isCleanHeadingLine(trimmed, 9)) {
            academicIdx.push(i);
            hasNumberedAcademic++;
        }
    }
    if (hasNumberedAcademic >= 2 && academicIdx.length >= 2) {
        return splitByLineIndices(lines, academicIdx);
    }

    // 4. Roman numeral headings ("I. Tổng quan", "II. Kiến trúc")
    const romanIdx: number[] = [];
    for (let i = 0; i < lines.length; i++) {
        const trimmed = lines[i].trim();
        if (ROMAN_HEADING_RE.test(trimmed) && isCleanHeadingLine(trimmed, 9)) {
            romanIdx.push(i);
        }
    }
    if (romanIdx.length >= 2) {
        return splitByLineIndices(lines, romanIdx);
    }

    // 5. Dotted single-level headings ("1. Giới thiệu", "2. Cơ sở lý thuyết") — skip numbered lists after ":"
    const dottedIdx: number[] = [];
    for (let i = 0; i < lines.length; i++) {
        const trimmed = lines[i].trim();
        const prev = i > 0 ? lines[i - 1].trim() : "";
        if (prev.endsWith(":")) continue;
        if (DOTTED_SINGLE_HEADING_RE.test(trimmed) && isCleanHeadingLine(trimmed, 7)) {
            dottedIdx.push(i);
        }
    }
    if (dottedIdx.length >= 2) {
        return splitByLineIndices(lines, dottedIdx);
    }

    // 6. Semantic paragraph fallback
    if (normalized.length > 1500) {
        return splitByParagraphBudget(normalized);
    }

    const firstLine = lines.find((l) => l.trim().length > 0)?.trim() || "Nội dung chính";
    return [{ title: firstLine.slice(0, 120), content: normalized }];
}
