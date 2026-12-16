import {Shell} from '../../ui/shell';
export default async function Page({params}:{params:Promise<{page?:string[]}>}) {
 return <Shell segments={(await params).page??[]} />;
}
