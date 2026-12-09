// The folder listings of the DTIPlayground server shared by every file browser (one cache for the page).
import { listDir } from 'src/api/files';
import { DirCache } from './listing';

export const serverFiles = new DirCache(listDir);
