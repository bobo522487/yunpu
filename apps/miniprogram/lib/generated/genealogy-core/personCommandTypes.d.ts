import type { CoreRelationKind, CoreSex } from "./types";
export type PersonCommandErrorCode = "missing_display_name" | "missing_anchor_person_id" | "unsupported_relation_role" | "missing_record_id" | "missing_value" | "missing_custom_label" | "missing_event_content" | "unsupported_edit_mode" | "viewer_self_restricted";
export type PersonCommandResult<T> = {
    ok: true;
    payload: T;
} | {
    ok: false;
    code: PersonCommandErrorCode;
    message: string;
};
export interface CoreCommandStructuredDate {
    schemaVersion: 2;
    kind: "date" | "phrase";
    qualifier?: "exact";
    calendar?: "gregorian";
    precision?: "year" | "month" | "day";
    date?: string;
    phrase?: string;
}
export interface CoreCommandStructuredPlace {
    schemaVersion: 1;
    kind: "phrase";
    originalText: string;
}
export interface CorePersonNameRecord {
    id?: string | null;
    kind?: string | null;
    value?: string | null;
    surname?: string | null;
    isPrimary?: boolean | null;
}
export interface CorePersonEventRecord {
    id?: string | null;
    type?: string | null;
}
export interface CorePersonCommandTarget {
    id?: string | null;
    version?: number | null;
    displayName?: string | null;
    surname?: string | null;
    sex?: CoreSex | string | null;
    biography?: string | null;
    biographyManual?: boolean | null;
    extras?: Record<string, unknown> | null;
    names?: readonly (CorePersonNameRecord | null | undefined)[] | null;
    events?: readonly (CorePersonEventRecord | null | undefined)[] | null;
}
export interface CorePersonScalarPatch {
    sex?: CoreSex;
    surname?: string | null;
    birthYear?: number | null;
    deathYear?: number | null;
    isLiving?: boolean;
    generationWord?: string | null;
    relationTitle?: string | null;
    biography?: string | null;
    biographyManual?: boolean;
}
export interface CorePersonNameCreateInput {
    kind: string;
    value: string;
    label?: string;
    surname?: string;
    isPrimary?: boolean;
}
export interface CorePersonNameUpdateInput {
    id: string;
    kind?: string;
    value?: string;
    label?: string | null;
    surname?: string | null;
}
export interface CorePersonEventCreateInput {
    type: string;
    place?: string | null;
    structuredDate?: CoreCommandStructuredDate | null;
    structuredPlace?: CoreCommandStructuredPlace | null;
    description?: string;
}
export interface CorePersonEventUpdateInput {
    id: string;
    type?: string;
    place?: string | null;
    structuredDate?: CoreCommandStructuredDate | null;
    structuredPlace?: CoreCommandStructuredPlace | null;
    description?: string | null;
}
export interface CorePersonAttributeCreateInput {
    kind: string;
    value: string;
    label?: string;
}
export interface CorePersonAttributeUpdateInput {
    id: string;
    value?: string;
    label?: string;
}
export interface CorePersonAggregatePatch {
    person?: CorePersonScalarPatch;
    names?: {
        create?: CorePersonNameCreateInput[];
        update?: CorePersonNameUpdateInput[];
        deleteIds?: string[];
    };
    events?: {
        create?: CorePersonEventCreateInput[];
        update?: CorePersonEventUpdateInput[];
        deleteIds?: string[];
    };
    attributes?: {
        create?: CorePersonAttributeCreateInput[];
        update?: CorePersonAttributeUpdateInput[];
        deleteIds?: string[];
    };
}
export interface CoreUpdatePersonAggregatePayload extends CorePersonAggregatePatch {
    version: number;
}
export interface VitalNameCommandInput {
    displayName?: string | null;
    surname?: string | null;
    name?: string | null;
    sex?: CoreSex;
    isLiving?: boolean;
    generationWord?: string | null;
    relationTitle?: string | null;
}
export interface VitalNameCommandOptions {
    isViewerSelf?: boolean;
    emptyNameMessage?: string;
}
export interface BiographySaveCommandOptions {
    autoBiography?: string;
}
export type InlinePersonEditMode = "name" | "gender" | "biography" | "birth" | "death" | "burial" | "basicInfo" | "event";
export interface InlinePersonEditForm {
    displayName?: string | null;
    surname?: string | null;
    generationWord?: string | null;
    relationTitle?: string | null;
    sex?: CoreSex | string | null;
    biography?: string | null;
    isLiving?: boolean | null;
    dateText?: string | null;
    placeText?: string | null;
    descText?: string | null;
    eventId?: string | null;
    group?: "name" | "attribute" | string | null;
    rawId?: string | null;
    code?: string | null;
    value?: string | null;
    customLabel?: string | null;
    eventType?: string | null;
}
export interface InlinePersonEditOptions {
    isViewerSelf?: boolean;
    isDelete?: boolean;
    autoBiography?: string;
}
export interface EditPersonAggregateForm {
    displayName?: string | null;
    surname?: string | null;
    sex?: CoreSex | string | null;
    isLiving?: boolean | null;
    birthYear?: string | number | null;
    deathYear?: string | number | null;
    generationWord?: string | null;
    relationTitle?: string | null;
    biography?: string | null;
}
export interface EditPersonAggregateOptions {
    isViewerSelf?: boolean;
    autoBiography?: string;
}
export type CoreRelativeRole = "father" | "mother" | "spouse" | "son" | "daughter";
export interface CoreCreatePersonForm {
    displayName?: string | null;
    surname?: string | null;
    sex?: CoreSex | string | null;
    isLiving?: boolean | null;
    birthYear?: string | number | null;
    deathYear?: string | number | null;
    generationWord?: string | null;
    relationTitle?: string | null;
    biography?: string | null;
}
export interface CoreCreatePersonPayload {
    lineageId?: string;
    displayName: string;
    sex: CoreSex;
    isLiving: boolean;
    surname?: string;
    generationWord?: string;
    relationTitle?: string;
    biography?: string;
    birthYear?: number;
    deathYear?: number;
}
export interface CoreCreateRelativeRelationPayload {
    direction: "new_to_other" | "other_to_new";
    kind: CoreRelationKind;
    toRoleLabel?: string;
}
export interface CoreCreateRelativePayload {
    anchorPersonId: string;
    person: CoreCreatePersonPayload;
    relations: [CoreCreateRelativeRelationPayload];
}
export interface BuildCreateRelativeCommandInput {
    anchorPersonId?: string | null;
    role: CoreRelativeRole | string;
    form: CoreCreatePersonForm | null | undefined;
    lineageId?: string | null;
    kind?: CoreRelationKind;
    toRoleLabel?: string | null;
}
export interface BuildCreateProgenitorCommandInput {
    lineageId?: string | null;
    form: CoreCreatePersonForm | null | undefined;
}
