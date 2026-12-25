import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse, stringify } from 'yaml';

interface WorkflowStep {
	name?: string;
	id?: string;
	if?: string;
	uses?: string;
	with?: Record<string, unknown>;
	env?: Record<string, string>;
	run?: string;
}

interface WorkflowJob {
	if?: string;
	needs?: string | string[];
	env?: Record<string, string>;
	permissions?: Record<string, string>;
	strategy?: {
		matrix?: Record<string, unknown>;
	};
	steps?: WorkflowStep[];
}

interface WorkflowDoc {
	env?: Record<string, string>;
	permissions?: Record<string, string>;
	concurrency?: {
		group?: string;
		'cancel-in-progress'?: string | boolean;
	};
	jobs?: Record<string, WorkflowJob>;
}

interface IssueFormItem {
	type?: string;
	id?: string;
	attributes?: {
		label?: string;
		value?: string;
	};
}

interface IssueFormDoc {
	name?: string;
	description?: string;
	title?: string;
	body?: IssueFormItem[];
}

const repoRoot = join(import.meta.dirname, '..', '..', '..');
const staticDir = join(import.meta.dirname, '..', 'static');

const readStatic = (fileName: string): string => readFileSync(join(staticDir, fileName), 'utf8');

const loadYaml = (fileName: string): unknown => parse(readStatic(fileName));

const needsOf = (job: WorkflowJob | undefined): string[] => [job?.needs ?? []].flat();

const MAJOR_TAG_PATTERN = /^[^@\s/]+\/[^@\s]+@v[1-9]\d*$/;
const COMMIT_SHA_PATTERN = /@[0-9a-f]{40}\b/;
const INPUT_TYPES = new Set(['textarea', 'input', 'dropdown', 'checkboxes']);

describe('github static templates', () => {
	describe('cicd.yml', () => {
		const rawTemplate = readStatic('cicd.yml');
		const workflow = parse(rawTemplate) as WorkflowDoc;
		const jobsMap = workflow.jobs ?? {};
		const jobs = Object.entries(jobsMap);

		it('matches the live workflow of this repository', () => {
			const live = readFileSync(join(repoRoot, '.github', 'workflows', 'cicd.yml'), 'utf8');
			expect(live).toBe(rawTemplate);
		});

		it('releases after needed conditional jobs are skipped', () => {
			const release = jobsMap['release'];
			const needs = needsOf(release);
			const needResultConditions = needs.map((job) =>
				jobsMap[job]?.if === undefined
					? `needs.${job}.result == 'success'`
					: `(needs.${job}.result == 'success' || needs.${job}.result == 'skipped')`,
			);
			const conditions = (release?.if ?? '').trim().split(/ &&\n/);

			expect(needResultConditions.some((condition) => condition.includes('skipped'))).toBe(
				true,
			);
			expect(conditions).toStrictEqual([
				'!cancelled()',
				...needResultConditions,
				'needs.collect.outputs.non_published_packages',
				"needs.collect.outputs.non_published_packages != '[]'",
				'github.ref_name == github.event.repository.default_branch',
				"github.event_name != 'pull_request'",
			]);
		});

		it('needs every job whose outputs or result a job reads', () => {
			for (const [jobName, job] of jobs) {
				const readJobs = new Set(
					stringify(job)
						.matchAll(/needs\.([\w-]+)\./g)
						.map((match) => match[1]),
				);
				for (const readJob of readJobs) {
					expect(needsOf(job), `${jobName} reads ${String(readJob)}`).toContain(readJob);
				}
			}
		});

		it('runs only scripts defined in the root package.json of this repository', () => {
			const rootPackageJson = JSON.parse(
				readFileSync(join(repoRoot, 'package.json'), 'utf8'),
			) as { scripts: Record<string, string> };
			const lintKinds = (jobsMap['lint']?.strategy?.matrix?.['lint-kind'] ?? []) as string[];
			const runScripts = [
				...rawTemplate.matchAll(/pnpm run ([\w:-]+)$/gm).map((match) => match[1]),
				...lintKinds.map((lintKind) => `lint:${lintKind}`),
			];

			expect(lintKinds).not.toHaveLength(0);
			expect(runScripts).toContain('docs:build');
			for (const script of runScripts) {
				expect(Object.keys(rootPackageJson.scripts)).toContain(script);
			}
		});

		it('uses least-privilege top-level permissions and scoped job permissions', () => {
			expect(workflow.permissions).toEqual({ contents: 'read' });

			const jobsWithIdToken = jobs
				.filter(([, job]) => job.permissions?.['id-token'] === 'write')
				.map(([name]) => name);
			expect(jobsWithIdToken.toSorted((a, b) => a.localeCompare(b))).toEqual([
				'deploy-github-pages',
				'release',
			]);

			const jobsWithPagesWrite = jobs
				.filter(([, job]) => job.permissions?.['pages'] === 'write')
				.map(([name]) => name);
			expect(jobsWithPagesWrite).toEqual(['deploy-github-pages']);

			const jobsUsingPagesApi = jobs.filter(([, job]) =>
				(job.steps ?? []).some(
					(step) =>
						(step.uses?.startsWith('AlexAegis/check-github-pages@') ?? false) ||
						(step.uses?.startsWith('actions/configure-pages@') ?? false),
				),
			);
			expect(jobsUsingPagesApi.length).toBeGreaterThan(0);
			for (const [jobName, job] of jobsUsingPagesApi) {
				expect(['read', 'write'], `${jobName} needs pages permission`).toContain(
					job.permissions?.['pages'],
				);
			}

			for (const [jobName, job] of jobs) {
				const usesCheckout = (job.steps ?? []).some((step) =>
					step.uses?.startsWith('actions/checkout@'),
				);
				if (usesCheckout && job.permissions) {
					expect(['read', 'write'], `${jobName} needs contents permission`).toContain(
						job.permissions['contents'],
					);
				}
			}
		});

		it('scopes concurrency by event and cancels only pull requests', () => {
			expect(workflow.concurrency?.group).toContain('github.event_name');
			expect(workflow.concurrency?.group).toContain('github.event.pull_request.number');
			expect(workflow.concurrency?.['cancel-in-progress']).toBe(
				"${{ github.event_name == 'pull_request' }}",
			);
		});

		it('uses major version tags for every uses action without commit SHAs', () => {
			expect(rawTemplate).not.toMatch(COMMIT_SHA_PATTERN);

			const usesEntries = jobs.flatMap(([jobName, job]) =>
				(job.steps ?? [])
					.filter((step): step is WorkflowStep & { uses: string } => Boolean(step.uses))
					.map((step) => ({ jobName, uses: step.uses })),
			);

			expect(usesEntries.length).toBeGreaterThan(0);
			for (const entry of usesEntries) {
				expect(entry.uses, `${entry.jobName}: ${entry.uses}`).toMatch(MAJOR_TAG_PATTERN);
			}
		});

		it('avoids direct GitHub expression interpolation inside run blocks', () => {
			const runSteps = jobs.flatMap(([jobName, job]) =>
				(job.steps ?? [])
					.filter((step): step is WorkflowStep & { run: string } => Boolean(step.run))
					.map((step) => ({ jobName, stepName: step.name, run: step.run })),
			);

			expect(runSteps.length).toBeGreaterThan(0);
			for (const step of runSteps) {
				expect(step.run, `${step.jobName} / ${step.stepName ?? ''}`).not.toContain('${{');
			}
		});

		it('hardens release checkout, turbo execution, npm upgrade guard and empty matrix guard', () => {
			const releaseJob = workflow.jobs?.['release'];
			expect(releaseJob).toBeDefined();
			expect(releaseJob?.if).toContain(
				"needs.collect.outputs.non_published_packages != '[]'",
			);

			const checkoutStep = releaseJob?.steps?.find((step) => step.name === 'checkout');
			expect(checkoutStep?.with).toEqual({
				'fetch-depth': 1,
				submodules: true,
				lfs: true,
			});

			const releaseRuns = (releaseJob?.steps ?? []).map((step) => step.run ?? '').join('\n');
			expect(releaseRuns).toContain('pnpm exec turbo run build-lib_');
			expect(releaseRuns).toContain('pnpm exec turbo run publint_');
			expect(releaseRuns).not.toContain('npx turbo');

			const npmStep = releaseJob?.steps?.find(
				(step) => step.name === 'ensure npm supports trusted publishing',
			);
			expect(npmStep?.run).toContain('$(npm --version)');
			expect(npmStep?.run).toContain('npm install -g npm@latest');
			expect(npmStep?.run).not.toMatch(/npm@\d/);
		});

		it('guards 404.html fallback copy and coverage uploads', () => {
			const preparePagesSteps = jobs.flatMap(([, job]) =>
				(job.steps ?? []).filter((step) => step.name?.startsWith('prepare pages')),
			);
			expect(preparePagesSteps.length).toBeGreaterThan(0);
			for (const step of preparePagesSteps) {
				expect(step.run).toContain('[ ! -f "$PAGES_DEPLOY_ARTIFACT_DIR/404.html" ]');
			}

			const testSteps = workflow.jobs?.['test']?.steps ?? [];
			const coverageCheckStep = testSteps.find((step) => step.id === 'coverage-check');
			const codacyStep = testSteps.find((step) =>
				step.uses?.startsWith('codacy/codacy-coverage-reporter-action@'),
			);
			const codecovStep = testSteps.find((step) =>
				step.uses?.startsWith('codecov/codecov-action@'),
			);

			expect(coverageCheckStep?.env?.['CODACY_PROJECT_TOKEN']).toContain(
				'secrets.CODACY_PROJECT_TOKEN',
			);
			expect(coverageCheckStep?.env?.['CODECOV_TOKEN']).toContain('secrets.CODECOV_TOKEN');
			expect(coverageCheckStep?.run).toContain('has_codacy_token=true');
			expect(coverageCheckStep?.run).toContain('has_codecov_token=true');

			expect(codacyStep?.if).toContain("steps.coverage-check.outputs.has_coverage == 'true'");
			expect(codacyStep?.if).toContain(
				"steps.coverage-check.outputs.has_codacy_token == 'true'",
			);
			expect(codacyStep?.env).toBeUndefined();

			expect(codecovStep?.if).toContain(
				"steps.coverage-check.outputs.has_coverage == 'true'",
			);
			expect(codecovStep?.if).toContain(
				"steps.coverage-check.outputs.has_codecov_token == 'true'",
			);
			expect(codecovStep?.env).toBeUndefined();
		});

		it('shows a failed coverage upload without failing the test job', () => {
			const uploadSteps = (jobsMap['test']?.steps ?? []).filter((step) =>
				step.name?.startsWith('upload coverage result to'),
			);

			expect(uploadSteps).toMatchObject([
				{ 'continue-on-error': true, 'timeout-minutes': 5 },
				{
					'continue-on-error': true,
					'timeout-minutes': 5,
					with: { fail_ci_if_error: true },
				},
			]);
		});

		it('only references workflow-level or job-level env vars inside step if conditions', () => {
			for (const [jobName, job] of jobs) {
				const visibleEnv = new Set([
					...Object.keys(workflow.env ?? {}),
					...Object.keys(job.env ?? {}),
				]);
				const steps = job.steps ?? [];
				for (const step of steps) {
					if (!step.if) {
						continue;
					}
					const envMatches = step.if.matchAll(/\benv\.([A-Za-z_][A-Za-z0-9_]*)\b/g);
					for (const match of envMatches) {
						const varName = match[1];
						expect(
							varName && visibleEnv.has(varName),
							`${jobName} / ${step.name ?? ''}: env.${varName ?? ''} is not defined at workflow or job level`,
						).toBe(true);
					}
				}
			}
		});
	});

	describe('issue forms', () => {
		it.each([
			['bug_report.yml', '[Bug]: '],
			['feature_request.yml', '[Feature]: '],
		])(
			'%s matches live template and satisfies GitHub Issue Form schema',
			(fileName, expectedTitle) => {
				const rawForm = readStatic(fileName);
				const liveForm = readFileSync(
					join(repoRoot, '.github', 'ISSUE_TEMPLATE', fileName),
					'utf8',
				);
				expect(liveForm).toBe(rawForm);

				const form = loadYaml(fileName) as IssueFormDoc;
				expect(form.title).toBe(expectedTitle);
				expect(Array.isArray(form.body)).toBe(true);

				const body = form.body ?? [];
				const markdownItems = body.filter((item) => item.type === 'markdown');
				for (const item of markdownItems) {
					expect(item.attributes?.value?.trim().length ?? 0).toBeGreaterThan(0);
				}

				const inputItems = body.filter((item) => item.type && INPUT_TYPES.has(item.type));
				expect(inputItems.length).toBeGreaterThan(0);
				for (const item of inputItems) {
					expect(item.id?.trim().length ?? 0).toBeGreaterThan(0);
					expect(item.attributes?.label?.trim().length ?? 0).toBeGreaterThan(0);
				}
			},
		);
	});
});
