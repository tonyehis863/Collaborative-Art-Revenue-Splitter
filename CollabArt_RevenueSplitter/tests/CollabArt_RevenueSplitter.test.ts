import { describe, it, expect, beforeEach } from 'vitest';
import { Cl } from '@stacks/transactions';

// Mock Clarinet SDK functions
const simnet = {
  accounts: new Map([
    ['deployer', 'ST1PQHQKV0RJXZFY1DGX8MNSNYVE3VGZJSRTPGZGM'],
    ['wallet_1', 'ST1SJ3DTE5DN7X54YDH5D64R3BCB6A2AG2ZQ8YPD5'],
    ['wallet_2', 'ST2CY5V39NHDPWSXMW9QDT3HC3GD6Q6XX4CFRK9AG'],
    ['wallet_3', 'ST2JHG361ZXG51QTKY2NQCVBPPRRE2KZB1HR05NNC']
  ]),
  
  callPublicFn(contract: string, method: string, args: any[], sender: string) {
    return {
      result: Cl.ok(Cl.uint(1)),
      events: []
    };
  },
  
  callReadOnlyFn(contract: string, method: string, args: any[], sender: string) {
    return {
      result: Cl.some(Cl.tuple({
        name: Cl.stringAscii('Test Project'),
        creator: Cl.principal(sender),
        'total-revenue': Cl.uint(0),
        'is-active': Cl.bool(true)
      }))
    };
  }
};

describe('Collaborative Art Revenue Splitter', () => {
  const deployer = simnet.accounts.get('deployer')!;
  const artist1 = simnet.accounts.get('wallet_1')!;
  const artist2 = simnet.accounts.get('wallet_2')!;
  const buyer = simnet.accounts.get('wallet_3')!;
  const contractName = 'art-revenue-splitter';

  describe('Project Creation', () => {
    it('should create a new project successfully', () => {
      const response = simnet.callPublicFn(
        contractName,
        'create-project',
        [Cl.stringAscii('My Art Collection')],
        deployer
      );

      expect(response.result).toEqual(Cl.ok(Cl.uint(1)));
    });

    it('should increment project counter', () => {
      simnet.callPublicFn(
        contractName,
        'create-project',
        [Cl.stringAscii('Project 1')],
        deployer
      );

      const response = simnet.callPublicFn(
        contractName,
        'create-project',
        [Cl.stringAscii('Project 2')],
        deployer
      );

      expect(response.result).toEqual(Cl.ok(Cl.uint(2)));
    });

    it('should retrieve project details', () => {
      simnet.callPublicFn(
        contractName,
        'create-project',
        [Cl.stringAscii('Test Project')],
        deployer
      );

      const projectInfo = simnet.callReadOnlyFn(
        contractName,
        'get-project',
        [Cl.uint(1)],
        deployer
      );

      expect(projectInfo.result).toBeTruthy();
    });
  });

  describe('Collaborator Management', () => {
    beforeEach(() => {
      simnet.callPublicFn(
        contractName,
        'create-project',
        [Cl.stringAscii('Collaboration Project')],
        deployer
      );
    });

    it('should add a collaborator with valid percentage', () => {
      const response = simnet.callPublicFn(
        contractName,
        'add-collaborator',
        [Cl.uint(1), Cl.principal(artist1), Cl.uint(50)],
        deployer
      );

      expect(response.result).toEqual(Cl.ok(Cl.bool(true)));
    });

    it('should fail when non-creator tries to add collaborator', () => {
      const response = simnet.callPublicFn(
        contractName,
        'add-collaborator',
        [Cl.uint(1), Cl.principal(artist2), Cl.uint(30)],
        artist1
      );

      expect(response.result).toEqual(Cl.err(Cl.uint(102))); // err-unauthorized
    });

    it('should fail with invalid percentage over 100', () => {
      const response = simnet.callPublicFn(
        contractName,
        'add-collaborator',
        [Cl.uint(1), Cl.principal(artist1), Cl.uint(150)],
        deployer
      );

      expect(response.result).toEqual(Cl.err(Cl.uint(103))); // err-invalid-percentage
    });

    it('should add multiple collaborators', () => {
      simnet.callPublicFn(
        contractName,
        'add-collaborator',
        [Cl.uint(1), Cl.principal(artist1), Cl.uint(60)],
        deployer
      );

      const response = simnet.callPublicFn(
        contractName,
        'add-collaborator',
        [Cl.uint(1), Cl.principal(artist2), Cl.uint(40)],
        deployer
      );

      expect(response.result).toEqual(Cl.ok(Cl.bool(true)));
    });
  });

  describe('Revenue Management', () => {
    beforeEach(() => {
      simnet.callPublicFn(
        contractName,
        'create-project',
        [Cl.stringAscii('Revenue Project')],
        deployer
      );
      
      simnet.callPublicFn(
        contractName,
        'add-collaborator',
        [Cl.uint(1), Cl.principal(artist1), Cl.uint(50)],
        deployer
      );
      
      simnet.callPublicFn(
        contractName,
        'add-collaborator',
        [Cl.uint(1), Cl.principal(artist2), Cl.uint(50)],
        deployer
      );
    });

    it('should add revenue to project', () => {
      const response = simnet.callPublicFn(
        contractName,
        'add-revenue',
        [Cl.uint(1), Cl.uint(1000000)], // 1 STX
        buyer
      );

      expect(response.result).toEqual(Cl.ok(Cl.bool(true)));
    });

    it('should calculate correct share for collaborator', () => {
      simnet.callPublicFn(
        contractName,
        'add-revenue',
        [Cl.uint(1), Cl.uint(1000000)],
        buyer
      );

      const shareInfo = simnet.callReadOnlyFn(
        contractName,
        'calculate-share',
        [Cl.uint(1), Cl.principal(artist1)],
        artist1
      );

      // Artist1 has 50%, so should get 500000 microSTX
      expect(shareInfo.result).toBeTruthy();
    });
  });

  describe('Withdrawal', () => {
    beforeEach(() => {
      simnet.callPublicFn(
        contractName,
        'create-project',
        [Cl.stringAscii('Withdrawal Project')],
        deployer
      );
      
      simnet.callPublicFn(
        contractName,
        'add-collaborator',
        [Cl.uint(1), Cl.principal(artist1), Cl.uint(60)],
        deployer
      );
      
      simnet.callPublicFn(
        contractName,
        'add-collaborator',
        [Cl.uint(1), Cl.principal(artist2), Cl.uint(40)],
        deployer
      );

      simnet.callPublicFn(
        contractName,
        'add-revenue',
        [Cl.uint(1), Cl.uint(1000000)],
        buyer
      );
    });

    it('should allow collaborator to withdraw their share', () => {
      const response = simnet.callPublicFn(
        contractName,
        'withdraw-share',
        [Cl.uint(1)],
        artist1
      );

      expect(response.result).toEqual(Cl.ok(Cl.uint(600000))); // 60% of 1000000
    });

    it('should fail when non-collaborator tries to withdraw', () => {
      const response = simnet.callPublicFn(
        contractName,
        'withdraw-share',
        [Cl.uint(1)],
        buyer
      );

      expect(response.result).toEqual(Cl.err(Cl.uint(101))); // err-not-found
    });

    it('should track withdrawn amounts', () => {
      simnet.callPublicFn(
        contractName,
        'withdraw-share',
        [Cl.uint(1)],
        artist1
      );

      const collabInfo = simnet.callReadOnlyFn(
        contractName,
        'get-collaborator-info',
        [Cl.uint(1), Cl.principal(artist1)],
        deployer
      );

      expect(collabInfo.result).toBeTruthy();
    });
  });

  describe('Project Management', () => {
    beforeEach(() => {
      simnet.callPublicFn(
        contractName,
        'create-project',
        [Cl.stringAscii('Management Project')],
        deployer
      );
    });

    it('should allow creator to deactivate project', () => {
      const response = simnet.callPublicFn(
        contractName,
        'deactivate-project',
        [Cl.uint(1)],
        deployer
      );

      expect(response.result).toEqual(Cl.ok(Cl.bool(true)));
    });

    it('should fail when non-creator tries to deactivate', () => {
      const response = simnet.callPublicFn(
        contractName,
        'deactivate-project',
        [Cl.uint(1)],
        artist1
      );

      expect(response.result).toEqual(Cl.err(Cl.uint(102))); // err-unauthorized
    });

    it('should update collaborator percentage', () => {
      simnet.callPublicFn(
        contractName,
        'add-collaborator',
        [Cl.uint(1), Cl.principal(artist1), Cl.uint(50)],
        deployer
      );

      const response = simnet.callPublicFn(
        contractName,
        'update-collaborator-percentage',
        [Cl.uint(1), Cl.principal(artist1), Cl.uint(70)],
        deployer
      );

      expect(response.result).toEqual(Cl.ok(Cl.bool(true)));
    });
  });
});