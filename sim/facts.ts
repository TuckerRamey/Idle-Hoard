// What the runner and the report need to know about the sim, without playing.

import { PATHS, PLANS } from './paths';
import { SKILLS } from './warren';
import { STYLES } from './styles';

export const facts = {
  styles: STYLES.map((s) => ({ id: s.id, name: s.name })),
  plans: PLANS.map((p) => ({ id: p.id, name: p.name })),
  paths: PATHS.map((p) => ({ id: p.id, name: p.name, stepName: p.stepName })),
  skills: SKILLS.map((s) => s.name),
};
