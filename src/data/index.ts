import { getDB } from '../lib/db';
import { Repository } from './repository';

export const repo = new Repository(getDB());
export { Repository } from './repository';
