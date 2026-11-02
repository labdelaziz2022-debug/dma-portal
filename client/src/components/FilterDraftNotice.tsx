import {filterDraftChanged} from '../lib/filterDraft';
/** Never display filter values here: some fields contain restricted account identifiers. */
export function FilterDraftNotice({draft,applied}:{draft:object;applied:object}){return filterDraftChanged(draft,applied)?<p className="et-draft-note" role="status">Changes not applied · select Apply filters</p>:null;}
