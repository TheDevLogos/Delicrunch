import config from './foodImpactModel.json';
const normalize=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/[ _]+/g,'-');
export const CO2_FACTORS=config.FACTORS;
export const getCO2Factor=category=>{const g=config.GROUPS.find(x=>x.keys.includes(normalize(category)))||{mix:{grains:0.5,vegetables:0.3,poultry:0.2}};return Object.entries(g.mix).reduce((n,[k,v])=>n+config.FACTORS[k]*v,0);};
export const estimateWeight=category=>config.GROUPS.find(x=>x.keys.includes(normalize(category)))?.weight||0.4;
export const calculateCO2Saved=(category,quantity=1,weightKg=null)=>Number((getCO2Factor(category)*(Number(weightKg)>0?Number(weightKg):estimateWeight(category))*quantity).toFixed(2));
export const getCO2ImpactDescription=kg=>`≈ ${Number(kg).toFixed(2)} kg CO₂e de huella asociada al alimento rescatado. Estimación, no reducción neta certificada.`;
export default {CO2_FACTORS,getCO2Factor,calculateCO2Saved,getCO2ImpactDescription};
