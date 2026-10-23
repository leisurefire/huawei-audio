import {enhanceSelects} from './ui/select-menu.ts';
import {enhanceRanges} from './ui/range.ts';
import {enhanceSegments} from './ui/segmented.ts';

/** Shared mount/update hook for the product and component review page. */
export function enhanceControls(root:ParentNode=document):void {
 enhanceSelects(root);
 enhanceRanges(root);
 enhanceSegments(root);
}
