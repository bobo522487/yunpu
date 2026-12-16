import type { CreateProjectPayload, ProjectStatus } from './api';

export function toCreateProjectPayload(values: {
  name: string;
  description: string;
  status: ProjectStatus;
  surname?: string;
  ancestor?: string;
  junwang?: string;
  hallName?: string;
  originText?: string;
  projectLevel?: number;
}): CreateProjectPayload {
  return {
    name: values.name.trim(),
    status: values.status,
    surname: values.surname?.trim() || undefined,
    ancestor: values.ancestor?.trim() || undefined,
    junwang: values.junwang?.trim() || undefined,
    hallName: values.hallName?.trim() || undefined,
    originText: values.originText?.trim() || undefined,
    description: values.description.trim() || undefined,
    projectLevel: values.projectLevel ?? 1,
  };
}