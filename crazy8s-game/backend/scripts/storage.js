// The private bucket that backups are kept in. Speaks S3, so any provider will do.
const { AwsClient } = require('aws4fetch');

const storageFrom = ({ BACKUP_ENDPOINT, BACKUP_BUCKET, BACKUP_KEY_ID, BACKUP_SECRET, BACKUP_REGION = 'auto', BACKUP_PATH_STYLE }) => {
    if (!BACKUP_ENDPOINT || !BACKUP_BUCKET || !BACKUP_KEY_ID || !BACKUP_SECRET) {
        throw new Error('Set BACKUP_ENDPOINT, BACKUP_BUCKET, BACKUP_KEY_ID and BACKUP_SECRET');
    }
    const client = new AwsClient({ accessKeyId: BACKUP_KEY_ID, secretAccessKey: BACKUP_SECRET, region: BACKUP_REGION, service: 's3' });
    const base = new URL(BACKUP_ENDPOINT);
    if (BACKUP_PATH_STYLE === 'true') base.pathname = `/${BACKUP_BUCKET}/`;
    else base.hostname = `${BACKUP_BUCKET}.${base.hostname}`;

    const call = async (method, path, body) => {
        const response = await client.fetch(new URL(path, base), { method, body, signal: AbortSignal.timeout(60 * 1000) });
        if (!response.ok) throw new Error(`The backup storage answered ${response.status} to ${method}`);
        return Buffer.from(await response.arrayBuffer());
    };

    return {
        put: (name, data) => call('PUT', name, data),
        get: (name) => call('GET', name),
        remove: (name) => call('DELETE', name),
        // Up to 1000 names, in alphabetical order
        list: async (prefix) => {
            const xml = (await call('GET', `?list-type=2&prefix=${encodeURIComponent(prefix)}`)).toString();
            return [...xml.matchAll(/<Key>([^<]+)<\/Key>/g)].map(match => match[1]).sort();
        }
    };
};

module.exports = { storageFrom };
