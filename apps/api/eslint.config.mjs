import { createConfig } from '@salissa/config/eslint';

export default createConfig({ node: true, tsconfigRootDir: import.meta.dirname });
