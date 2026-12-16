export type Category={id:string;name:string;name_hi:string;active:boolean;display_order:number};
export type Shortcut=Category&{service_id:string|null;category_id:string|null};
export type Catalog={categories:Category[];shortcuts:Shortcut[]};
export function normalize(value:string){return value.toLowerCase().replaceAll('colour','color').replace(/[’']/g,'').trim()}
