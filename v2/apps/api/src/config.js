import { z } from 'zod';

const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(0).max(65535).default(4000),
    DATABASE_URL: z.string().min(1),
    BRAND_ID: z.string().min(1).default('merfee'),
    SESSION_SECRET: z.string().min(32),
    COMPUTE_SECRET: z.string().min(32),
    GPU_MODE: z.enum(['fixtures', 'modal']).default('fixtures'),
    COMPUTE_URL: z.string().url().optional(),
    CATALOG_DIR: z.string().optional(),
    QUOTA_IMAGES: z.coerce.number().int().positive().default(1000),
    QUOTA_VIDEOS: z.coerce.number().int().positive().default(250),
    RETENTION_INPUT_HOURS: z.coerce.number().int().positive().default(168),
    RETENTION_OUTPUT_DAYS: z.coerce.number().int().positive().default(90)
  })
  .superRefine((value, ctx) => {
    if (value.GPU_MODE === 'modal' && !value.COMPUTE_URL) {
      ctx.addIssue({ code: 'custom', path: ['COMPUTE_URL'], message: 'required when GPU_MODE=modal' });
    }
  });

export function loadConfig(env = process.env) {
  return schema.parse(env);
}
