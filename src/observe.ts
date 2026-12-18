import { createObserveModule } from '@nestjs/observe';

// Una sola llamada, compartida por AppModule y main.ts.
export const { ObserveModule, ObserveInstrument } = createObserveModule();
