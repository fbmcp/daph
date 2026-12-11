// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import { Api } from '../api/generated/api';
import {
  createReportDocument,
  deleteReportDocument,
  getReportDocument,
  listReportDocuments,
  updateReportDocument,
} from '../api/generated/functions';
import type { SaveReportDocumentRequest } from '../api/generated/models';
import type { ReportContent, ReportDocument, ReportSummary } from './models/reports';

/** Users' reports in fbmcp-c (`/report-documents`). Exports happen in the browser. */
@Injectable({ providedIn: 'root' })
export class ReportDocumentsRepository {
  private readonly api = inject(Api);

  async list(): Promise<ReportSummary[]> {
    return (await this.api.invoke(listReportDocuments)) as ReportSummary[];
  }

  async get(reportId: string): Promise<ReportDocument> {
    return (await this.api.invoke(getReportDocument, { reportId })) as unknown as ReportDocument;
  }

  async create(content: ReportContent): Promise<ReportDocument> {
    return (await this.api.invoke(createReportDocument, {
      body: toBody(content),
    })) as unknown as ReportDocument;
  }

  /** Replaces the whole report, only on top of the version that has `eTag`. */
  async update(reportId: string, content: ReportContent, eTag: string): Promise<ReportDocument> {
    return (await this.api.invoke(updateReportDocument, {
      reportId,
      'If-Match': eTag,
      body: toBody(content),
    })) as unknown as ReportDocument;
  }

  async delete(reportId: string): Promise<void> {
    await this.api.invoke(deleteReportDocument, { reportId });
  }
}

function toBody(c: ReportContent): SaveReportDocumentRequest {
  return c as unknown as SaveReportDocumentRequest;
}
