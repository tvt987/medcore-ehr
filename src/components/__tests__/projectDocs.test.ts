import { describe, expect, it } from 'vitest';
import { PROJECT_DOCS, parseMarkdownBlocks } from '../ProjectDocsDrawer';
import drawerSource from '../ProjectDocsDrawer.tsx?raw';

const FORBIDDEN_EMOJI_OR_DINGBAT_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
const FORBIDDEN_TAG_RE = new RegExp(
  '<\\s*(scr' + 'ipt|ifr' + 'ame|obj' + 'ect|emb' + 'ed|sty' + 'le|im' + 'g|sv' + 'g|for' + 'm|inp' + 'ut|di' + 'v|sp' + 'an)\\b',
  'i',
);

describe('MedCore EHR 4-File Documentation Dossier & Reader', () => {
  it('loads all 4 standalone Markdown docs non-empty with valid bilingual metadata', () => {
    expect(PROJECT_DOCS).toHaveLength(4);
    expect(PROJECT_DOCS.map((d) => d.filename)).toEqual([
      'docs/01-project-overview.md',
      'docs/02-user-guide.md',
      'docs/03-tech-architecture.md',
      'docs/04-engineering-skills.md',
    ]);

    for (const doc of PROJECT_DOCS) {
      expect(doc.content.trim().length, doc.filename).toBeGreaterThan(1500);
      expect(doc.viTab.length).toBeGreaterThan(3);
      expect(doc.enTab.length).toBeGreaterThan(3);

      const { blocks, headings } = parseMarkdownBlocks(doc.content);
      expect(blocks.length, doc.filename).toBeGreaterThan(8);
      expect(headings.length, doc.filename).toBeGreaterThanOrEqual(3);
      expect(blocks[0]?.type, `${doc.filename} starts with H1`).toBe('heading');
    }
  });

  it('grounds every document in factual MedCore EHR engines, Living World actors, and architecture', () => {
    const [overview, guide, arch, skills] = PROJECT_DOCS;

    // 01 Project Overview
    expect(overview.content).toContain('MedCore Clinical EHR');
    expect(overview.content).toContain('Attending Cardiologist');
    expect(overview.content).toContain('ICU Specialist Nurse');
    expect(overview.content).toContain('HL7 FHIR R4');
    expect(overview.content).toContain('200J');

    // 02 User Guide
    expect(guide.content).toContain('Ward Rounds');
    expect(guide.content).toContain('3D CT Scan');
    expect(guide.content).toContain('Arrhythmia Alert');
    expect(guide.content).toContain('Sinus Restored');
    expect(guide.content).toContain('200J');
    expect(guide.content).toContain('CPOE');
    expect(guide.content).toContain('HL7 FHIR R4');

    // 03 Tech Architecture
    expect(arch.content).toContain('19.1.0');
    expect(arch.content).toContain('0.187.0');
    expect(arch.content).toContain('0.162.1');
    expect(arch.content).toContain('0 PointLights');
    expect(arch.content).toContain('NonBlockingFenceQueue');
    expect(arch.content).toContain('tvt:pause-bg-webgl');
    expect(arch.content).toContain("default-src 'self'");

    // 04 Engineering Skills
    expect(skills.content).toContain('Solution Architect');
    expect(skills.content).toContain('golden_vectors.json');
    expect(skills.content).toContain('CardiacConductionXRayGLSL');
    expect(skills.content).toContain('HIPAA Zero-PHI');
  });

  it('contains strictly ZERO UI emojis, ZERO dingbats, and ZERO raw HTML injection sinks', () => {
    const forbiddenProtocol = ['java', 'script:'].join('');
    const forbiddenHandler = ['on', 'error='].join('');
    for (const doc of PROJECT_DOCS) {
      expect(FORBIDDEN_EMOJI_OR_DINGBAT_RE.test(doc.content), doc.filename).toBe(false);
      expect(FORBIDDEN_TAG_RE.test(doc.content), doc.filename).toBe(false);
      expect(doc.content.toLowerCase()).not.toContain(forbiddenProtocol);
      expect(doc.content.toLowerCase()).not.toContain(forbiddenHandler);
    }

    const forbiddenReactSink = ['dangerously', 'SetInnerHTML'].join('');
    const forbiddenDomSink = ['inner', 'HTML'].join('');
    const forbiddenEvalRe = new RegExp('\\b' + 'ev' + 'al\\s*\\(');

    expect(FORBIDDEN_EMOJI_OR_DINGBAT_RE.test(drawerSource)).toBe(false);
    expect(drawerSource).not.toContain(forbiddenReactSink);
    expect(drawerSource).not.toContain(forbiddenDomSink);
    expect(drawerSource).not.toMatch(forbiddenEvalRe);
    expect(drawerSource).toContain('tvt:pause-bg-webgl');
    expect(drawerSource).toContain('data-testid="project-docs-launcher"');
    expect(drawerSource).toContain('data-testid="project-docs-drawer"');
  });
});
