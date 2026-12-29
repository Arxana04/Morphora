export function puppetFormats(cli?:string): { puppetloom:boolean; cubism:boolean };
export function exportKit(bytes: Buffer, options:{root:string; signal?:AbortSignal;cli?:string}):Promise<Buffer>;
