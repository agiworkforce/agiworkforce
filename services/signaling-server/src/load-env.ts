import { config } from 'dotenv';

// Local development keeps its values in .env.local like every other app here;
// .env is still read after it. A deployed relay sets real environment variables,
// which neither file overrides.
config({ path: ['.env.local', '.env'] });
