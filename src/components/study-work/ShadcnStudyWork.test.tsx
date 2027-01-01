import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { ShadcnStudyWork } from './ShadcnStudyWork';

const profile = vi.hoisted(() => ({ nexus: '' }));
vi.mock('@/components/settings/AccountWorkspace', () => ({
  useAccount: () => ({ user: { app_metadata: profile } }),
}));
vi.mock('@/store/useNexusStore', () => ({
  useNexusStore: () => ({
    pomodoroTimeLeft: 1500,
    tasks: [],
    studyWorkItems: [
      { id: 'a', title: 'First task', space: 'hse', user: 'egor' },
      { id: 'b', title: 'Second task', space: 'yaprofi-cfo', user: 'together' },
      { id: 'c', title: 'Different assignee', space: 'hse', user: 'anya' },
      { id: 'd', title: 'Work task', space: 'work', user: 'egor' },
    ],
  }),
}));

describe('personal project boards', () => {
  it.each([undefined, 'study'] as const)('uses the same directions on entry via %s', area => {
    profile.nexus = 'egor';
    const first = renderToStaticMarkup(<ShadcnStudyWork area={area} />);
    expect(first).toContain('ВШЭ');
    expect(first).toContain('First task');
    expect(first).not.toMatch(/РУДН|Я-Проф|ДФО|Аня|Second task|Different assignee|Work task/);
    profile.nexus = 'anya';
    const second = renderToStaticMarkup(<ShadcnStudyWork area={area} />);
    expect(second).toContain('РУДН');
    expect(second).toContain('Я-Профессионал');
    expect(second).toContain('Second task');
    expect(second).not.toMatch(/ВШЭ|Егор|First task|Work task/);
  });
  it('keeps work separate and respects the assignee', () => {
    profile.nexus = 'egor';
    const work = renderToStaticMarkup(<ShadcnStudyWork area="work" />);
    expect(work).toContain('Work task');
    expect(work).not.toMatch(/Оценки|ВШЭ|РУДН|ДФО/);
    profile.nexus = 'anya';
    expect(renderToStaticMarkup(<ShadcnStudyWork area="work" />)).not.toContain('Work task');
  });
  it('does not default an unknown member to either university', () => {
    profile.nexus = '';
    expect(renderToStaticMarkup(<ShadcnStudyWork />)).not.toMatch(/ВШЭ|РУДН|ДФО|Оценки|First task|Second task/);
  });
});
