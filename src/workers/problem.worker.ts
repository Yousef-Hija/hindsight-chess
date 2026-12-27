/** Solves chess problems off the main thread. */
import { expand, judge, nearMisses } from '@/core/problems/play';
import { serve } from './remote';

serve({ judge, expand, nearMisses });
