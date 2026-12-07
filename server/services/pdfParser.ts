import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import { SKILL_TAXONOMY } from './skillTaxonomy.ts';

const SECTION_HEADERS: Array<[string, RegExp]> = [
  ['Skills', /^\s*(technical\s+skills|skills|core\s+competencies|tech\s+stack)\b/i],
  ['Experience', /^\s*(experience|work\s+experience|internships|employment)\b/i],
  ['Projects', /^\s*(projects|academic\s+projects|personal\s+projects)\b/i],
  ['Education', /^\s*(education|academic\s+background)\b/i],
  ['Certifications', /^\s*(certifications|certificates|licenses)\b/i],
];

export async function extractPdfText(pdfBuffer: Buffer): Promise<{ pageCount: number; text: string }> {
  const uint8 = new Uint8Array(pdfBuffer);
  let pdf: Awaited<ReturnType<typeof pdfjsLib.getDocument>['promise']>;
  try {
    const loadingTask = pdfjsLib.getDocument({ data: uint8, useSystemFonts: true, verbosity: 0 });
    pdf = await loadingTask.promise;
  } catch {
    throw new Error('Unable to read the uploaded PDF. Ensure it is a valid, unencrypted PDF file.');
  }
  const pageCount = pdf.numPages;
  const pages: string[] = [];

  for (let pageNum = 1; pageNum <= pageCount; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const content = await page.getTextContent();
    const lines: string[] = [];
    let currentLine: string[] = [];
    let lastY: number | null = null;

    for (const item of content.items) {
      if (!('str' in item)) continue;
      const textPart = item.str;
      const y = Array.isArray(item.transform) ? Number(item.transform[5]) : null;
      if (lastY !== null && y !== null && Math.abs(y - lastY) > 3 && currentLine.length > 0) {
        lines.push(currentLine.join(' ').trim());
        currentLine = [];
      }
      if (textPart.trim()) {
        currentLine.push(textPart.trim());
      }
      if ('hasEOL' in item && item.hasEOL && currentLine.length > 0) {
        lines.push(currentLine.join(' ').trim());
        currentLine = [];
        lastY = null;
      } else if (y !== null) {
        lastY = y;
      }
    }
    if (currentLine.length > 0) {
      lines.push(currentLine.join(' ').trim());
    }
    pages.push(lines.filter(Boolean).join('\n'));
  }

  return {
    pageCount,
    text: pages.join('\n').trim(),
  };
}

export async function parseResumePdf(pdfBuffer: Buffer) {
  const { pageCount, text } = await extractPdfText(pdfBuffer);
  if (!text) {
    throw new Error('No selectable text could be extracted from the uploaded PDF.');
  }

  const sections: Record<string, string> = { General: '' };
  let currentSection = 'General';

  for (const line of text.split(/\r?\n/)) {
    let matchedSection: string | null = null;
    for (const [secName, regex] of SECTION_HEADERS) {
      if (line.trim().length <= 45 && regex.test(line)) {
        matchedSection = secName;
        break;
      }
    }
    if (matchedSection) {
      currentSection = matchedSection;
      if (!sections[currentSection]) sections[currentSection] = '';
    } else {
      sections[currentSection] = (sections[currentSection] || '') + line + '\n';
    }
  }

  const skills: Array<{
    skillName: string;
    normalizedName: string;
    category: string;
    sourceSection: string;
    mentionCount: number;
    confidence: number;
  }> = [];

  for (const spec of SKILL_TAXONOMY) {
    let totalMentions = 0;
    let bestSection = 'General';
    let bestSectionCount = 0;

    for (const [secName, secText] of Object.entries(sections)) {
      let secCount = 0;
      for (const pattern of spec.patterns) {
        const re = new RegExp(pattern.source, 'gi');
        const matches = secText.match(re);
        if (matches) secCount += matches.length;
      }
      if (secCount > 0) {
        totalMentions += secCount;
        if (secCount > bestSectionCount || (secCount === bestSectionCount && secName === 'Skills')) {
          bestSectionCount = secCount;
          bestSection = secName;
        }
      }
    }

    if (totalMentions > 0) {
      const bonus = ['Skills', 'Projects', 'Experience'].includes(bestSection) ? 0.1 : 0;
      const confidence = Math.min(0.98, 0.65 + bonus + Math.min(totalMentions, 4) * 0.05);
      skills.push({
        skillName: spec.canonical,
        normalizedName: spec.normalized,
        category: spec.category,
        sourceSection: bestSection,
        mentionCount: totalMentions,
        confidence: Number(confidence.toFixed(2)),
      });
    }
  }

  const sectionsDetected: Record<string, number> = {};
  const sectionExcerpts: Record<string, string> = {};
  for (const [key, val] of Object.entries(sections)) {
    if (val.trim()) {
      sectionsDetected[key] = val.trim().length;
      if (key !== 'General') {
        sectionExcerpts[key] = val.trim().slice(0, 500);
      }
    }
  }

  return {
    pageCount,
    extractedText: text,
    sectionsDetected,
    sectionExcerpts,
    skills,
  };
}

export function extractSectionExcerpts(fullText: string): Record<string, string> {
  const sections: Record<string, string> = { General: '' };
  let currentSection = 'General';
  for (const line of fullText.split(/\r?\n/)) {
    let matchedSection: string | null = null;
    for (const [secName, regex] of SECTION_HEADERS) {
      if (line.trim().length <= 45 && regex.test(line)) {
        matchedSection = secName;
        break;
      }
    }
    if (matchedSection) {
      currentSection = matchedSection;
      if (!sections[currentSection]) sections[currentSection] = '';
    } else {
      sections[currentSection] = (sections[currentSection] || '') + line + '\n';
    }
  }
  const excerpts: Record<string, string> = {};
  for (const [key, val] of Object.entries(sections)) {
    if (val.trim() && key !== 'General') {
      excerpts[key] = val.trim().slice(0, 500);
    }
  }
  return excerpts;
}
