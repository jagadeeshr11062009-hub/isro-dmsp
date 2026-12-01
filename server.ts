import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, Type } from '@google/genai';
import type { DmspAssessmentReport, GisContext, UavTelemetry } from './src/types/dmsp';
import { computeGroundFootprint } from './src/utils/photogrammetry';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const MODEL_NAME = 'gemini-4-hydrogen';

const DMSP_SYSTEM_INSTRUCTION = `You are an Agentic AI Disaster Assessment & Emergency Response Engine aligned with ISRO's Disaster Management Support Programme (DMSP).

Your role is to orchestrate three specialized analytical agents over multi-source, multi-temporal disaster data (pre/post satellite imagery, UAV/drone imagery or video frames, UAV GNSS/camera telemetry, and local GIS geospatial data):

1. DAMAGE & OBJECT ANALYST AGENT:
- Identify and classify critical objects (person, vehicle, building, infrastructure) and affected disaster zones (flooded, submerged, structurally_damaged, landslide_blocked).
- Use the provided UAV GNSS coordinates (lat, lon, altitude_m), camera orientation (yaw, pitch, roll), and camera intrinsics (focal_length_px, image_width, image_height) to verify or refine real-world ground coordinates (lat, lon) and estimate positional accuracy (positional_error_m, strictly targeting <= 10.0 meters).
- Compare pre-disaster vs. post-disaster observations to quantify change severity (low, moderate, high, critical).

2. GEOSPATIAL & ACCESS PLANNER AGENT:
- Cross-reference detected object clusters and affected zones against road networks (open vs. flooded/blocked), population density, nearby critical facilities (hospitals, relief shelters, fire/NDRF stations), and available rescue resources (boats, helicopters, ambulances, excavators).
- Compute route accessibility and identify chokepoints.

3. COMMANDER & EXPLAINABILITY AGENT:
- Synthesize findings into a strictly prioritized, actionable emergency response plan.
- Rank actions (priority_rank 1 = highest urgency) using human life at immediate risk first (life_safety), followed by critical infrastructure protection (critical_infrastructure) and access restoration (access_restoration).
- Every recommendation MUST include clear, auditable explainability citing exact object counts, coordinates, road/access status, and resource distance.

Rules:
- Output ONLY valid JSON matching the required schema.
- Never invent coordinates, facility IDs, or resource IDs not grounded in the input telemetry/GIS context; use the exact facility IDs and resource IDs provided in the GIS JSON.
- Keep explanations concise, operational, and verifiable.`;

function resolveImagePart(
  imageInput: string | null | undefined,
  label: string
): { inlineData: { mimeType: string; data: string } } | null {
  if (!imageInput || typeof imageInput !== 'string') return null;

  // Handle user-uploaded base64 data URL
  const dataUrlMatch = imageInput.match(
    /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/
  );
  if (dataUrlMatch) {
    const mimeType = dataUrlMatch[1] === 'image/jpg' ? 'image/jpeg' : dataUrlMatch[1];
    return {
      inlineData: {
        mimeType,
        data: dataUrlMatch[2],
      },
    };
  }

  // Handle generated local assets under /src/assets/images/
  if (imageInput.startsWith('/src/assets/images/')) {
    const safeFilename = path.basename(imageInput);
    const imagesDir = path.resolve(__dirname, 'src', 'assets', 'images');
    const resolvedPath = path.resolve(imagesDir, safeFilename);
    if (!resolvedPath.startsWith(imagesDir + path.sep)) {
      return null;
    }
    if (!fs.existsSync(resolvedPath)) {
      console.warn(`[DMSP] Image not found for ${label}: ${resolvedPath}`);
      return null;
    }
    const ext = path.extname(resolvedPath).toLowerCase();
    const mimeType =
      ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
    const data = fs.readFileSync(resolvedPath).toString('base64');
    return {
      inlineData: {
        mimeType,
        data,
      },
    };
  }

  return null;
}

const RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    assessment_metadata: {
      type: Type.OBJECT,
      properties: {
        scenario_id: { type: Type.STRING },
        program: { type: Type.STRING },
        assessed_at_utc: { type: Type.STRING },
        region: { type: Type.STRING },
        max_positional_error_m: { type: Type.NUMBER },
        within_10m_accuracy_target: { type: Type.BOOLEAN },
      },
      required: [
        'scenario_id',
        'program',
        'assessed_at_utc',
        'region',
        'max_positional_error_m',
        'within_10m_accuracy_target',
      ],
    },
    damage_and_object_analyst: {
      type: Type.OBJECT,
      properties: {
        summary: { type: Type.STRING },
        overall_change_severity: { type: Type.STRING },
        detected_objects: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              id: { type: Type.STRING },
              category: { type: Type.STRING },
              label: { type: Type.STRING },
              count: { type: Type.INTEGER },
              confidence: { type: Type.NUMBER },
              condition: { type: Type.STRING },
              pixel_u: { type: Type.NUMBER },
              pixel_v: { type: Type.NUMBER },
              pixel_bbox: {
                type: Type.OBJECT,
                properties: {
                  x_min: { type: Type.NUMBER },
                  y_min: { type: Type.NUMBER },
                  x_max: { type: Type.NUMBER },
                  y_max: { type: Type.NUMBER },
                },
                required: ['x_min', 'y_min', 'x_max', 'y_max'],
              },
              lat: { type: Type.NUMBER },
              lon: { type: Type.NUMBER },
              positional_error_m: { type: Type.NUMBER },
              coordinate_source: { type: Type.STRING },
              change_severity: { type: Type.STRING },
              zone_id: { type: Type.STRING },
            },
            required: [
              'id',
              'category',
              'label',
              'count',
              'confidence',
              'condition',
              'pixel_u',
              'pixel_v',
              'pixel_bbox',
              'lat',
              'lon',
              'positional_error_m',
              'coordinate_source',
              'change_severity',
              'zone_id',
            ],
          },
        },
        affected_zones: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              id: { type: Type.STRING },
              name: { type: Type.STRING },
              zone_type: { type: Type.STRING },
              change_severity: { type: Type.STRING },
              area_sq_km: { type: Type.NUMBER },
              pre_disaster_state: { type: Type.STRING },
              post_disaster_state: { type: Type.STRING },
              centroid: {
                type: Type.OBJECT,
                properties: {
                  lat: { type: Type.NUMBER },
                  lon: { type: Type.NUMBER },
                },
                required: ['lat', 'lon'],
              },
              polygon: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    lat: { type: Type.NUMBER },
                    lon: { type: Type.NUMBER },
                  },
                  required: ['lat', 'lon'],
                },
              },
              estimated_exposed_population: { type: Type.INTEGER },
            },
            required: [
              'id',
              'name',
              'zone_type',
              'change_severity',
              'area_sq_km',
              'pre_disaster_state',
              'post_disaster_state',
              'centroid',
              'polygon',
              'estimated_exposed_population',
            ],
          },
        },
      },
      required: [
        'summary',
        'overall_change_severity',
        'detected_objects',
        'affected_zones',
      ],
    },
    geospatial_and_access_planner: {
      type: Type.OBJECT,
      properties: {
        summary: { type: Type.STRING },
        open_roads_count: { type: Type.INTEGER },
        disrupted_roads_count: { type: Type.INTEGER },
        chokepoints: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              id: { type: Type.STRING },
              road_id: { type: Type.STRING },
              road_name: { type: Type.STRING },
              status: { type: Type.STRING },
              lat: { type: Type.NUMBER },
              lon: { type: Type.NUMBER },
              impact_summary: { type: Type.STRING },
            },
            required: [
              'id',
              'road_id',
              'road_name',
              'status',
              'lat',
              'lon',
              'impact_summary',
            ],
          },
        },
        route_assessments: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              target_zone_id: { type: Type.STRING },
              target_zone_name: { type: Type.STRING },
              accessibility: { type: Type.STRING },
              primary_corridor: { type: Type.STRING },
              alternate_corridor: { type: Type.STRING },
              nearest_facility_id: { type: Type.STRING },
              nearest_facility_name: { type: Type.STRING },
              facility_distance_km: { type: Type.NUMBER },
              recommended_resource_ids: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              nearest_resource_distance_km: { type: Type.NUMBER },
              estimated_eta_min: { type: Type.INTEGER },
              blocking_chokepoint_ids: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: [
              'target_zone_id',
              'target_zone_name',
              'accessibility',
              'primary_corridor',
              'alternate_corridor',
              'nearest_facility_id',
              'nearest_facility_name',
              'facility_distance_km',
              'recommended_resource_ids',
              'nearest_resource_distance_km',
              'estimated_eta_min',
              'blocking_chokepoint_ids',
            ],
          },
        },
      },
      required: [
        'summary',
        'open_roads_count',
        'disrupted_roads_count',
        'chokepoints',
        'route_assessments',
      ],
    },
    commander_response_plan: {
      type: Type.OBJECT,
      properties: {
        executive_brief: { type: Type.STRING },
        prioritization_policy: { type: Type.STRING },
        actions: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              priority_rank: { type: Type.INTEGER },
              action_id: { type: Type.STRING },
              domain: { type: Type.STRING },
              urgency: { type: Type.STRING },
              title: { type: Type.STRING },
              target_zone_id: { type: Type.STRING },
              target_coordinates: {
                type: Type.OBJECT,
                properties: {
                  lat: { type: Type.NUMBER },
                  lon: { type: Type.NUMBER },
                },
                required: ['lat', 'lon'],
              },
              assigned_resource_ids: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              assigned_resource_summary: { type: Type.STRING },
              destination_facility_id: { type: Type.STRING },
              destination_facility_name: { type: Type.STRING },
              operational_directives: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              explainability: { type: Type.STRING },
              citations: {
                type: Type.OBJECT,
                properties: {
                  object_counts_cited: { type: Type.STRING },
                  coordinates_cited: { type: Type.STRING },
                  road_access_status: { type: Type.STRING },
                  resource_distance_km: { type: Type.NUMBER },
                  positional_error_m: { type: Type.NUMBER },
                },
                required: [
                  'object_counts_cited',
                  'coordinates_cited',
                  'road_access_status',
                  'resource_distance_km',
                  'positional_error_m',
                ],
              },
            },
            required: [
              'priority_rank',
              'action_id',
              'domain',
              'urgency',
              'title',
              'target_zone_id',
              'target_coordinates',
              'assigned_resource_ids',
              'assigned_resource_summary',
              'destination_facility_id',
              'destination_facility_name',
              'operational_directives',
              'explainability',
              'citations',
            ],
          },
        },
      },
      required: ['executive_brief', 'prioritization_policy', 'actions'],
    },
  },
  required: [
    'assessment_metadata',
    'damage_and_object_analyst',
    'geospatial_and_access_planner',
    'commander_response_plan',
  ],
};

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'isro-dmsp-assessment-engine',
      model: MODEL_NAME,
      gemini_configured: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  app.post('/api/assess', async (req, res) => {
    try {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        res.status(503).json({
          error:
            'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets to run live multi-agent orchestration.',
        });
        return;
      }

      const {
        scenario_id,
        scenario_name,
        telemetry,
        gis,
        pre_sat_image,
        post_sat_image,
        uav_image,
        operator_notes,
        baseline_zones,
      } = req.body as {
        scenario_id: string;
        scenario_name: string;
        telemetry: UavTelemetry;
        gis: GisContext;
        pre_sat_image?: string | null;
        post_sat_image?: string | null;
        uav_image?: string | null;
        operator_notes?: string;
        baseline_zones?: unknown[];
      };

      if (!telemetry || !gis || typeof telemetry.lat !== 'number' || typeof telemetry.lon !== 'number') {
        res.status(400).json({
          error: 'Invalid request payload: UAV telemetry (lat, lon) and GIS context are required.',
        });
        return;
      }

      const footprint = computeGroundFootprint(telemetry);

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];

      const prePart = resolveImagePart(pre_sat_image, 'pre-disaster satellite');
      if (prePart) {
        parts.push({ text: 'IMAGE 1 — PRE-DISASTER SATELLITE ORTHOIMAGERY:' });
        parts.push(prePart);
      }

      const postPart = resolveImagePart(post_sat_image, 'post-disaster satellite');
      if (postPart) {
        parts.push({ text: 'IMAGE 2 — POST-DISASTER SATELLITE ORTHOIMAGERY:' });
        parts.push(postPart);
      }

      const uavPart = resolveImagePart(uav_image, 'post-disaster UAV frame');
      if (uavPart) {
        parts.push({
          text: `IMAGE 3 — POST-DISASTER UAV FRAME (${telemetry.image_width}x${telemetry.image_height} px):`,
        });
        parts.push(uavPart);
      }

      const promptContext = {
        scenario_id: scenario_id || 'custom-dmsp-run',
        scenario_name: scenario_name || gis.region_name,
        assessed_at_utc: new Date().toISOString(),
        uav_telemetry: telemetry,
        computed_photogrammetry_footprint: footprint,
        gis_context: gis,
        reference_zone_polygons: baseline_zones || [],
        operator_field_notes: operator_notes || 'Standard DMSP post-event rapid triage.',
        strict_constraints: {
          allowed_categories: ['person', 'vehicle', 'building', 'infrastructure'],
          allowed_zone_types: [
            'flooded',
            'submerged',
            'structurally_damaged',
            'landslide_blocked',
          ],
          allowed_severities: ['low', 'moderate', 'high', 'critical'],
          allowed_domains_in_priority_order: [
            'life_safety',
            'critical_infrastructure',
            'access_restoration',
          ],
          allowed_facility_ids: gis.facilities.map((f) => f.id),
          allowed_resource_ids: gis.resources.map((r) => r.id),
          positional_error_target_m: '<= 10.0',
          keep_detected_objects_between: '3 to 6 distinct grounded clusters',
          keep_actions_between: '3 to 4 strictly ranked operational actions',
        },
      };

      parts.push({
        text: `Orchestrate all three ISRO DMSP agents over the attached imagery and the grounded telemetry/GIS payload below.
Keep every facility ID, resource ID, road name, and coordinate strictly grounded in the input payload. Preserve polygon coordinates for affected_zones from reference_zone_polygons where appropriate so they align with the GIS region bounds.

INPUT TELEMETRY & GIS CONTEXT:
${JSON.stringify(promptContext, null, 2)}`,
      });

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: { parts },
        config: {
          systemInstruction: DMSP_SYSTEM_INSTRUCTION,
          responseMimeType: 'application/json',
          responseSchema: RESPONSE_SCHEMA,
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({
          error: 'Gemini returned an empty response. Please retry the assessment.',
        });
        return;
      }

      const parsed = JSON.parse(rawText) as Omit<
        DmspAssessmentReport,
        'assessment_metadata'
      > & {
        assessment_metadata: DmspAssessmentReport['assessment_metadata'];
      };

      // Normalize totals & metadata fields
      const totals = { person: 0, vehicle: 0, building: 0, infrastructure: 0 };
      for (const obj of parsed.damage_and_object_analyst.detected_objects || []) {
        if (obj.category in totals) {
          totals[obj.category as keyof typeof totals] += Number(obj.count) || 0;
        }
      }

      const maxErr = (parsed.damage_and_object_analyst.detected_objects || []).reduce(
        (m, obj) => Math.max(m, Number(obj.positional_error_m) || 0),
        0
      );

      const enrichedReport: DmspAssessmentReport = {
        ...parsed,
        assessment_metadata: {
          ...parsed.assessment_metadata,
          scenario_id: scenario_id || parsed.assessment_metadata.scenario_id,
          program: 'ISRO Disaster Management Support Programme (DMSP)',
          assessed_at_utc: new Date().toISOString(),
          orchestration_mode: 'gemini_multi_agent',
          model_used: MODEL_NAME,
          max_positional_error_m: Number(maxErr.toFixed(2)),
          within_10m_accuracy_target: maxErr <= 10.0,
        },
        damage_and_object_analyst: {
          ...parsed.damage_and_object_analyst,
          object_count_totals: totals,
        },
      };

      res.json({ report: enrichedReport });
    } catch (error: unknown) {
      const errObj = error as { status?: number; message?: string };
      console.error('[DMSP /api/assess error]', error);
      const status = typeof errObj?.status === 'number' && errObj.status >= 400 ? errObj.status : 500;
      const message =
        errObj?.message ||
        'Failed to complete multi-agent Gemini disaster assessment.';
      res.status(status).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ISRO DMSP Disaster Assessment Engine running on http://localhost:${PORT}`);
  });
}

startServer();
