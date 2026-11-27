
export function createColonyClass(CONFIG) {
let nextColonyId = 1;

class ColonyManager {
  constructor() {
    // colonyId -> { id, memberIds: Set<orgId>, bonds: [{a, b, restLength}], createdAt }
    this.colonies = new Map();
    // orgId -> colonyId (fast lookup)
    this.orgToColony = new Map();
  }

  /**
   * Form a spring bond between parent and child organisms.
   * Called when child is born from a parent with adhesion > 0.6.
   */
  formBond(parentOrg, childOrg) {
    const parentColonyId = this.orgToColony.get(parentOrg.id);

    if (parentColonyId !== undefined) {
      // Parent already in a colony — add child to it
      const colony = this.colonies.get(parentColonyId);
      if (colony) {
        // Enforce max colony size (micro-colonies capped at 6 cells)
        if (colony.memberIds.size >= 6) return;

        // The existing random direction of mitosis samples the inherited side-bud probability.
        let parentBondCount = 0;
        for (let b = 0; b < colony.bonds.length; b++) {
          if (colony.bonds[b].a === parentOrg.id || colony.bonds[b].b === parentOrg.id) {
            parentBondCount++;
          }
        }
        if (parentBondCount >= 3) return;
        if (parentBondCount === 2) {
          const angle=Math.atan2(childOrg.y-parentOrg.y,childOrg.x-parentOrg.x);
          const roll=(angle+Math.PI)/(2*Math.PI);
          if (roll >= (parentOrg.genome.sideBud ?? parentOrg.genome.adhesion)) return;
        }

        const restLength = (parentOrg.size + childOrg.size) * 1.8;
        const bond = { a: parentOrg.id, b: childOrg.id, restLength };
        colony.memberIds.add(childOrg.id);
        colony.bonds.push(bond);
        this.orgToColony.set(childOrg.id, parentColonyId);
        return;
      }
    }

    // Create a new colony with both organisms
    const restLength = (parentOrg.size + childOrg.size) * 1.8;
    const bond = { a: parentOrg.id, b: childOrg.id, restLength };
    const id = nextColonyId++;
    const colony = {
      id,
      memberIds: new Set([parentOrg.id, childOrg.id]),
      bonds: [bond],
      createdAt: Date.now()
    };
    this.colonies.set(id, colony);
    this.orgToColony.set(parentOrg.id, id);
    this.orgToColony.set(childOrg.id, id);
  }

  /**
   * Apply Hookean spring forces + alignment torque on all bonded pairs.
   * Must be O(total bonds) — very lightweight at 10 Hz.
   */
  applyBondPhysics(organismsById, terrain=null) {
    for (const [colonyId, colony] of [...this.colonies.entries()]) {
      const neighbours = new Map();
      for (let b = 0; b < colony.bonds.length; b++) {
        const bond = colony.bonds[b];
        const orgA = organismsById.get(bond.a);
        const orgB = organismsById.get(bond.b);
        bond.flow = 0;
        if (!orgA || !orgB) continue;

        const dx = orgB.x - orgA.x;
        const dy = orgB.y - orgA.y;
        const dist = Math.sqrt(dx * dx + dy * dy) || 0.01;

        // Tension snap: if bond stretched beyond 2.6x rest length, it breaks
        const strength=((orgA.genome?.adhesion??0.5)+(orgB.genome?.adhesion??0.5))/2;
        if (dist > bond.restLength * (1.85+1.45*strength)) {
          colony.bonds.splice(b, 1);
          b--;
          continue;
        }

        const displacement = dist - bond.restLength;

        // Hookean spring: F = k * displacement
        const k = 0.075+0.085*strength;
        const force = k * displacement;
        const fx = (dx / dist) * force;
        const fy = (dy / dist) * force;

        // Apply equal and opposite forces
        orgA.vx += fx * 0.5;
        orgA.vy += fy * 0.5;
        orgB.vx -= fx * 0.5;
        orgB.vy -= fy * 0.5;

        for (const [joint,tip] of [[orgA,orgB],[orgB,orgA]]) {
          if (!neighbours.has(joint)) neighbours.set(joint,[]);
          neighbours.get(joint).push(tip);
        }
        // A crosswise membrane presents a larger area to the relative flow.
        if (terrain) {
          const water=terrain.sample((orgA.x+orgB.x)/2,(orgA.y+orgB.y)/2);
          const nx=-dy/dist, ny=dx/dist;
          for (const cell of [orgA,orgB]) {
            const slip=(cell.vx-water.currentX)*nx+(cell.vy-water.currentY)*ny;
            const drag=slip*Math.min(0.16,0.035*dist/bond.restLength*(1+strength));
            cell.vx-=drag*nx; cell.vy-=drag*ny;
          }
        }

        // Mild heading alignment torque (colony members swim together)
        const headingDiff = orgB.heading - orgA.heading;
        const wrappedDiff = Math.atan2(Math.sin(headingDiff), Math.cos(headingDiff));
        const alignForce = wrappedDiff * 0.03;
        orgA.heading += alignForce;
        orgB.heading -= alignForce;
      }

      // If bonds broke, dissolve empty colonies
      if (colony.bonds.length === 0) {
        for (const memberId of colony.memberIds) {
          this.orgToColony.delete(memberId);
        }
        this.colonies.delete(colonyId);
        continue;
      }

      for (const [joint,tips] of neighbours) {
        const spread=joint.genome?.budAngle ?? joint.body?.elongation ?? 0.5;
        const target=tips.length===3 ? (0.42+0.23*spread)*Math.PI : (0.54+0.44*spread)*Math.PI;
        for (let i=0;i<tips.length;i++) for(let j=i+1;j<tips.length;j++) {
          const a=tips[i],b=tips[j];
          const ax=a.x-joint.x,ay=a.y-joint.y,bx=b.x-joint.x,by=b.y-joint.y;
          const al=Math.hypot(ax,ay),bl=Math.hypot(bx,by);
          if(al<0.1 || bl<0.1) continue;
          const cross=ax*by-ay*bx;
          const angle=Math.atan2(Math.abs(cross),ax*bx+ay*by);
          const error=tips.length===3?Math.max(0,target-angle):target-angle;
          const torque=error*(cross<0?-1:1)*0.09*Math.min(al,bl);
          const fax=ay*torque/(al*al),fay=-ax*torque/(al*al);
          const fbx=-by*torque/(bl*bl),fby=bx*torque/(bl*bl);
          a.vx+=fax;a.vy+=fay;b.vx+=fbx;b.vy+=fby;
          joint.vx-=fax+fbx;joint.vy-=fay+fby;
        }
      }
      for (const component of this.splitDisconnected(colony)) {
        for (const bond of component.bonds) {
          const a=organismsById.get(bond.a),b=organismsById.get(bond.b);
          if(!a || !b) continue;
          const donor=a.energy>b.energy?a:b, recipient=donor===a?b:a;
          const amount=Math.max(0,Math.min(2,(donor.energy-recipient.energy)*0.04,
            donor.energy-60,CONFIG.MAX_ORGANISM_ENERGY-recipient.energy));
          donor.energy-=amount;recipient.energy+=amount;
          bond.flow=donor===a?amount:-amount;
        }
      }
    }
  }

  splitDisconnected(colony) {
    const adjacency = new Map([...colony.memberIds].map(id => [id, []]));
    for (const b of colony.bonds) { adjacency.get(b.a)?.push(b.b); adjacency.get(b.b)?.push(b.a); }
    const remaining = new Set(colony.memberIds), components = [];
    while (remaining.size) {
      const stack = [remaining.values().next().value], component = new Set();
      while (stack.length) {
        const id = stack.pop();
        if (!remaining.delete(id)) continue;
        component.add(id); stack.push(...(adjacency.get(id) ?? []));
      }
      components.push(component);
    }
    if (components.length < 2) return [colony];
    const surviving = [];
    this.colonies.delete(colony.id);
    for (const id of colony.memberIds) this.orgToColony.delete(id);
    let first = true;
    for (const members of components) {
      if (members.size < 2) continue;
      const id = first ? colony.id : nextColonyId++;
      first = false;
      this.colonies.set(id, { id, memberIds: members, bonds: colony.bonds.filter(b => members.has(b.a) && members.has(b.b)), createdAt: colony.createdAt });
      surviving.push(this.colonies.get(id));
      for (const member of members) this.orgToColony.set(member, id);
    }
    return surviving;
  }

  /**
   * Remove an organism from its colony when it dies.
   */
  removeOrganism(orgId) {
    const colonyId = this.orgToColony.get(orgId);
    if (colonyId === undefined) return;

    const colony = this.colonies.get(colonyId);
    if (!colony) {
      this.orgToColony.delete(orgId);
      return;
    }

    // Remove all bonds involving this organism
    colony.bonds = colony.bonds.filter(b => b.a !== orgId && b.b !== orgId);
    colony.memberIds.delete(orgId);
    this.orgToColony.delete(orgId);

    // Dissolve colony if fewer than 2 members remain
    if (colony.memberIds.size < 2) {
      for (const remainingId of colony.memberIds) {
        this.orgToColony.delete(remainingId);
      }
      this.colonies.delete(colonyId);
    }
  }

  /**
   * Get colony for a specific organism.
   */
  getColonyForOrganism(orgId) {
    const colonyId = this.orgToColony.get(orgId);
    if (colonyId === undefined) return null;
    return this.colonies.get(colonyId) || null;
  }

  /**
   * Serializable colony data for broadcast packet.
   * Returns flat bond array for minimal WebSocket payload.
   */
  getBondPairs() {
    const pairs = [];
    for (const colony of this.colonies.values()) {
      for (const bond of colony.bonds) {
        const flow=Math.round((bond.flow??0)*100);
        pairs.push(flow?{a:bond.a,b:bond.b,flow}:{a:bond.a,b:bond.b});
      }
    }
    return pairs;
  }

  /**
   * Full serializable data for persistence.
   */
  getSerializableData() {
    const data = [];
    for (const colony of this.colonies.values()) {
      data.push({
        id: colony.id,
        memberIds: Array.from(colony.memberIds),
        bonds: colony.bonds.map(b => ({ a: b.a, b: b.b, restLength: b.restLength })),
        createdAt: colony.createdAt
      });
    }
    return data;
  }

  /**
   * Restore colonies from persistence data.
   * Must be called AFTER organisms are restored so IDs match.
   */
  restoreFromData(colonyDataArray, organismsById) {
    this.colonies.clear();
    this.orgToColony.clear();

    if (!colonyDataArray || !Array.isArray(colonyDataArray)) return;

    for (const cd of colonyDataArray) {
      // Validate that member organisms still exist
      const validMembers = new Set();
      for (const memberId of cd.memberIds) {
        if (organismsById.has(memberId)) {
          validMembers.add(memberId);
        }
      }

      // Filter bonds to only those where both organisms exist
      const validBonds = cd.bonds.filter(b => organismsById.has(b.a) && organismsById.has(b.b));

      // Enforce max 6 members on restore to prevent oversized historical colonies
      let memberList = Array.from(validMembers);
      if (memberList.length > 6) {
        memberList = memberList.slice(0, 6);
      }
      const memberSet = new Set(memberList);
      const cappedBonds = validBonds.filter(b => memberSet.has(b.a) && memberSet.has(b.b));

      if (memberSet.size >= 2 && cappedBonds.length > 0) {
        const colony = {
          id: cd.id,
          memberIds: memberSet,
          bonds: cappedBonds,
          createdAt: cd.createdAt || Date.now()
        };

        this.colonies.set(colony.id, colony);
        for (const memberId of memberSet) {
          this.orgToColony.set(memberId, colony.id);
        }

        if (cd.id >= nextColonyId) {
          nextColonyId = cd.id + 1;
        }
      }
    }
  }

  /**
   * Stats for telemetry / AI observations.
   */
  getStats() {
    let colonyCount = 0;
    let largestSize = 0;
    let totalBonded = 0;

    for (const colony of this.colonies.values()) {
      colonyCount++;
      totalBonded += colony.memberIds.size;
      if (colony.memberIds.size > largestSize) {
        largestSize = colony.memberIds.size;
      }
    }

    return {
      colonyCount,
      largestColonySize: largestSize,
      totalBondedOrganisms: totalBonded
    };
  }
}

return ColonyManager;
}
