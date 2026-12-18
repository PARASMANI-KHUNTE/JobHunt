import test from 'node:test';
import assert from 'node:assert/strict';
import { JobHuntStore } from './database/store.js';
import { parseResumeText } from './services/resumeParser.js';

const INTERN_RESUME = `
Aarav Sharma
Python & React Developer
aarav.sharma@example.com | +91 9876543210

Skills
Python, FastAPI, React, PostgreSQL, Docker, Git

Experience
Python Developer Intern | FinEdge Labs (Jan 2025 - Jun 2025)
- Built REST APIs using FastAPI and PostgreSQL for internal analytics workflows.

Frontend Intern | CloudNest Tech (May 2024 - Jul 2024)
- Built responsive dashboards in React and integrated backend APIs.

Education
B.Tech Computer Science, NIT Raipur (2021 - 2025)
`;

function seedCompanyAndSource(store: JobHuntStore) {
  const { company } = store.upsertCompanyWithDeduplication({
    name: 'TestStack Labs',
    website: 'https://teststack.example.com',
    country_code: 'IN',
  });
  const source = store.addJobSource({
    companyId: company.id,
    sourceType: 'GREENHOUSE',
    sourceUrl: 'https://boards-api.greenhouse.io/v1/boards/teststack/jobs',
  });
  return { company, source };
}

test('Resume Matching: internship-only resume does not inflate experience_years across gaps', () => {
  const parsed = parseResumeText(INTERN_RESUME);
  assert.ok(parsed.work_experience.length >= 2, 'Expected both internships to be extracted');
  assert.ok(
    parsed.experience_years > 0 && parsed.experience_years <= 1.6,
    `Expected summed internship duration <= 1.6 yrs, got ${parsed.experience_years}`
  );
  const skillNames = parsed.skills.map((s) => s.skill_name);
  assert.ok(skillNames.includes('Python'));
  assert.ok(skillNames.includes('React'));
  assert.ok(skillNames.includes('FastAPI'));
});

test('Resume Matching: applyResumeProfile replaces stale skills, tightens experience cap, and filters mismatched jobs', () => {
  const store = new JobHuntStore(true);
  const initialProfile = store.getProfile();
  store.addCandidateSkill(initialProfile.id, 'TypeScript', 'ADVANCED', 3);
  store.addCandidateSkill(initialProfile.id, 'Node.js', 'ADVANCED', 3);
  store.updateProfile(initialProfile.user_id, {
    preferences: {
      ...initialProfile.preferences,
      target_roles: ['Node.js Backend Engineer'],
      maximum_experience: 6,
    },
  });

  const parsed = parseResumeText(INTERN_RESUME);
  const applied = store.applyResumeProfile({
    full_name: parsed.full_name || 'Aarav Sharma',
    headline: parsed.headline || 'Python & React Developer',
    summary: parsed.summary || undefined,
    experience_years: parsed.experience_years,
    resume_text: INTERN_RESUME,
    work_experience: parsed.work_experience,
    education: parsed.education,
    replace_skills: true,
    skills: parsed.skills.map((s) => ({
      skill_name: s.skill_name,
      proficiency: s.proficiency,
      years_experience: 1,
    })),
  });

  // Stale starter skills not on INTERN_RESUME should be replaced cleanly
  const appliedNames = applied.skills.map((s) => s.skill_name);
  assert.ok(appliedNames.includes('Python'));
  assert.ok(appliedNames.includes('React'));
  assert.ok(!appliedNames.includes('TypeScript'), 'Stale skill TypeScript should have been replaced');
  assert.ok(!appliedNames.includes('Node.js'), 'Stale skill Node.js should have been replaced');

  assert.ok(
    applied.profile.preferences.maximum_experience <= 2,
    `Expected tightened experience cap <= 2, got ${applied.profile.preferences.maximum_experience}`
  );
  assert.ok(applied.profile.preferences.target_roles.includes('Python & React Developer'));

  const { company, source } = seedCompanyAndSource(store);

  // 1. Entry-level Python & React job -> QUALIFIED
  const { job: goodJob } = store.upsertJobFromSource({
    company_id: company.id,
    source_id: source.id,
    external_id: 'match-good-python-react',
    title: 'Junior Python & React Developer',
    description:
      'Build REST APIs in FastAPI with PostgreSQL and frontend dashboards in React. 0-1 years experience.',
    location: 'Remote, India',
    country_code: 'IN',
    work_mode: 'REMOTE',
    employment_type: 'FULL_TIME',
    experience_min: 0,
    experience_max: 1,
    apply_url: 'https://example.com/jobs/python-react',
  });
  const goodEval = store.evaluateAndPersistJob(goodJob.id);
  assert.equal(goodEval.decision, 'QUALIFIED', `Expected QUALIFIED, got ${goodEval.decision}: ${goodEval.reasoning}`);
  assert.ok(goodEval.score >= 80, `Expected high match score >= 80, got ${goodEval.score}`);
  assert.ok(goodEval.matched_skills.includes('Python'));
  assert.ok(goodEval.matched_skills.includes('React'));

  // 2. Completely different stack (Java / Spring Boot / Angular / Oracle) -> REJECTED with 0 skill points
  const { job: wrongStackJob } = store.upsertJobFromSource({
    company_id: company.id,
    source_id: source.id,
    external_id: 'match-wrong-java-spring',
    title: 'Junior Java Backend Developer',
    description:
      'Hiring software developer proficient in Java, Spring Boot, Angular, and Oracle SQL databases. 0-1 years experience.',
    location: 'Remote, India',
    country_code: 'IN',
    work_mode: 'REMOTE',
    employment_type: 'FULL_TIME',
    experience_min: 0,
    experience_max: 1,
    apply_url: 'https://example.com/jobs/java-spring',
  });
  const wrongStackEval = store.evaluateAndPersistJob(wrongStackJob.id);
  assert.equal(wrongStackEval.decision, 'REJECTED');
  assert.equal(wrongStackEval.score_breakdown.technical_skills, 0);
  assert.ok(wrongStackEval.matched_skills.length === 0);
  assert.ok(wrongStackEval.missing_skills.includes('Java'));
  assert.ok(wrongStackEval.missing_skills.includes('Spring Boot'));

  // 3. Senior title with null experience_min -> REJECTED for 1-yr intern profile
  const { job: seniorTitleJob } = store.upsertJobFromSource({
    company_id: company.id,
    source_id: source.id,
    external_id: 'match-senior-python',
    title: 'Senior Python Developer',
    description: 'Own backend architecture using Python, FastAPI, PostgreSQL.',
    location: 'Remote, India',
    country_code: 'IN',
    work_mode: 'REMOTE',
    employment_type: 'FULL_TIME',
    experience_min: null,
    apply_url: 'https://example.com/jobs/senior-python',
  });
  const seniorEval = store.evaluateAndPersistJob(seniorTitleJob.id);
  assert.equal(seniorEval.decision, 'REJECTED');
  assert.equal(seniorEval.hard_filter_results.experience_eligible, false);
});

test('Resume Matching: symbolic skills C++ and PyTorch match C++ jobs without token collision', () => {
  const store = new JobHuntStore(true);
  store.applyResumeProfile({
    headline: 'ML & C++ Developer',
    experience_years: 1,
    resume_text: 'Built inference engines in C++ and PyTorch.',
    replace_skills: true,
    skills: [
      { skill_name: 'C++', proficiency: 'INTERMEDIATE', years_experience: 1 },
      { skill_name: 'PyTorch', proficiency: 'INTERMEDIATE', years_experience: 1 },
      { skill_name: 'Python', proficiency: 'INTERMEDIATE', years_experience: 1 },
    ],
  });

  const { company, source } = seedCompanyAndSource(store);

  const { job: cppJob } = store.upsertJobFromSource({
    company_id: company.id,
    source_id: source.id,
    external_id: 'match-cpp-ml',
    title: 'Junior C++ & ML Engineer',
    description: 'Optimize computer vision models in C++, Python, and PyTorch. 0-1 years experience.',
    location: 'Remote, India',
    country_code: 'IN',
    work_mode: 'REMOTE',
    experience_min: 0,
    apply_url: 'https://example.com/jobs/cpp-ml',
  });
  const cppEval = store.evaluateAndPersistJob(cppJob.id);
  assert.equal(cppEval.decision, 'QUALIFIED');
  assert.ok(cppEval.matched_skills.includes('C++'));
  assert.ok(cppEval.matched_skills.includes('PyTorch'));

  // PHP/Laravel job should NOT match cleanly
  const { job: phpJob } = store.upsertJobFromSource({
    company_id: company.id,
    source_id: source.id,
    external_id: 'match-php-laravel',
    title: 'PHP Laravel Developer',
    description: 'Build CRM portals using PHP, Laravel, and MySQL. 0-1 years experience.',
    location: 'Remote, India',
    country_code: 'IN',
    work_mode: 'REMOTE',
    experience_min: 0,
    apply_url: 'https://example.com/jobs/php-laravel',
  });
  const phpEval = store.evaluateAndPersistJob(phpJob.id);
  assert.equal(phpEval.decision, 'REJECTED');
  assert.equal(phpEval.score_breakdown.technical_skills, 0);
});
