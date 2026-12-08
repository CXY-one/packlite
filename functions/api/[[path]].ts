import { json } from '../_http';

export const onRequest: PagesFunction = () => json({ error: '接口不存在或请求方法无效。' }, 404);
