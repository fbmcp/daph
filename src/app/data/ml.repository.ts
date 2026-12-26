// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { PORTAL_CONFIG } from '../core/config';
import type {
  MlAnomalyDetectRequest,
  MlAnomalyDetectResponse,
  MlAttributionExplainRequest,
  MlAttributionExplainResponse,
  MlDriftCheckRequest,
  MlDriftCheckResponse,
  MlForecastPredictRequest,
  MlForecastPredictResponse,
  MlModelScoreRequest,
  MlModelScoreResponse,
  MlModelSummary,
  MlModelTrainRequest,
  MlModelTrainResponse,
  MlPaceForecastRequest,
  MlPaceForecastResponse,
  MlPrecursorMineRequest,
  MlPrecursorMineResponse,
  MlStatus,
} from './models/ml';

/**
 * Domain-agnostic client for fbmcp-ml through fbmcp-c's operator gateway (`/api/v1/ml/*`).
 * Auth and license headers are attached automatically by daph's HTTP interceptors.
 */
@Injectable({ providedIn: 'root' })
export class MlRepository {
  private readonly http = inject(HttpClient);
  private readonly config = inject(PORTAL_CONFIG);
  private statusPromise: Promise<MlStatus> | null = null;

  private url(path: string): string {
    const base = (this.config.apiUrl || '').replace(/\/$/, '');
    return `${base}/api/v1/ml/${path.replace(/^\//, '')}`;
  }

  /** Checks whether fbmcp-ml is configured and reachable; cached for the session unless forced. */
  status(force = false): Promise<MlStatus> {
    if (!force && this.statusPromise) return this.statusPromise;
    this.statusPromise = firstValueFrom(this.http.get<MlStatus>(this.url('status'))).catch(() => ({
      configured: false,
      reachable: false,
      version: null,
    }));
    return this.statusPromise;
  }

  detectAnomalies(body: MlAnomalyDetectRequest): Promise<MlAnomalyDetectResponse> {
    return firstValueFrom(
      this.http.post<MlAnomalyDetectResponse>(this.url('anomaly/detect'), body),
    );
  }

  explainAttribution(body: MlAttributionExplainRequest): Promise<MlAttributionExplainResponse> {
    return firstValueFrom(
      this.http.post<MlAttributionExplainResponse>(this.url('attribution/explain'), body),
    );
  }

  predictForecast(body: MlForecastPredictRequest): Promise<MlForecastPredictResponse> {
    return firstValueFrom(
      this.http.post<MlForecastPredictResponse>(this.url('forecast/predict'), body),
    );
  }

  predictPace(body: MlPaceForecastRequest): Promise<MlPaceForecastResponse> {
    return firstValueFrom(this.http.post<MlPaceForecastResponse>(this.url('forecast/pace'), body));
  }

  minePrecursors(body: MlPrecursorMineRequest): Promise<MlPrecursorMineResponse> {
    return firstValueFrom(
      this.http.post<MlPrecursorMineResponse>(this.url('precursors/mine'), body),
    );
  }

  async listModels(): Promise<MlModelSummary[]> {
    const res = await firstValueFrom(
      this.http.get<{ models: MlModelSummary[] }>(this.url('models')),
    );
    return res.models ?? [];
  }

  getModel(modelId: string, version?: number): Promise<MlModelSummary> {
    const qs = version ? `?version=${version}` : '';
    return firstValueFrom(
      this.http.get<MlModelSummary>(this.url(`models/${encodeURIComponent(modelId)}${qs}`)),
    );
  }

  trainModel(body: MlModelTrainRequest): Promise<MlModelTrainResponse> {
    return firstValueFrom(this.http.post<MlModelTrainResponse>(this.url('models'), body));
  }

  scoreModel(
    modelId: string,
    body: MlModelScoreRequest,
    version?: number,
  ): Promise<MlModelScoreResponse> {
    const qs = version ? `?version=${version}` : '';
    return firstValueFrom(
      this.http.post<MlModelScoreResponse>(
        this.url(`models/${encodeURIComponent(modelId)}/score${qs}`),
        body,
      ),
    );
  }

  checkDrift(
    modelId: string,
    body: MlDriftCheckRequest,
    version?: number,
  ): Promise<MlDriftCheckResponse> {
    const qs = version ? `?version=${version}` : '';
    return firstValueFrom(
      this.http.post<MlDriftCheckResponse>(
        this.url(`models/${encodeURIComponent(modelId)}/drift${qs}`),
        body,
      ),
    );
  }

  deleteModel(modelId: string): Promise<void> {
    return firstValueFrom(
      this.http.delete<void>(this.url(`models/${encodeURIComponent(modelId)}`)),
    );
  }
}
