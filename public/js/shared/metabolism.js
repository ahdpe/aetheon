export function dissolvedFeeding(org,maxEnergy){
  const efficiency=org.genome.metabolismEfficiency;
  // Efficient conversion is slower. Rich and dilute patches can therefore
  // favour different inherited strategies instead of one universally best gene.
  const yieldPerUnit=4*efficiency*(1-org.carnivory*.85)**2;
  const capacity=Math.max(.12,1-org.carnivory*.55)*(org.size*.22)*org.body.feeding/efficiency**2;
  const demand=Math.max(0,maxEnergy-org.energy);
  return {yieldPerUnit,intakeLimit:yieldPerUnit>0?Math.min(capacity,demand/yieldPerUnit):0};
}
