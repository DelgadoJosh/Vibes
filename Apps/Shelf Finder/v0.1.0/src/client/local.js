// The page and the service in one place: used by the browser demo.
const METHODS = ['subscribe', 'saveItem', 'removeItem', 'saveConfig', 'exportAll', 'importAll', 'simPlace', 'simSetOptions', 'simSetOffline', 'resetDemo']
export const createLocalClient = service => ({ kind: 'local', ...Object.fromEntries(METHODS.map(m => [m, service[m]])) })
