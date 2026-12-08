import { HttpError, json, type Env } from '../_http';

export const onRequest: PagesFunction<Env> = async ({ next }) => {
  try {
    return await next();
  } catch (error) {
    if (error instanceof HttpError) return json({ error: error.message }, error.status);
    console.error('PackLite API request failed', error instanceof Error ? error.name : 'Unknown error');
    return json({ error: '服务暂时不可用，请稍后重试。' }, 500);
  }
};
