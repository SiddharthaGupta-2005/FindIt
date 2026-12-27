export function createClaimController({ claimService }) {
  async function createClaim(req, res, next) {
    try {
      const claim = await claimService.createClaim({
        itemId: req.params.id,
        claimantId: req.user.id,
        answer: req.body.answer,
      });
      return res.status(201).json({ claim });
    } catch (err) {
      return next(err);
    }
  }

  async function listItemClaims(req, res, next) {
    try {
      const claims = await claimService.listClaimsForItem({
        itemId: req.params.id,
        requesterId: req.user.id,
      });
      return res.status(200).json({ claims });
    } catch (err) {
      return next(err);
    }
  }

  async function listMyClaims(req, res, next) {
    try {
      const claims = await claimService.listMyClaims(req.user.id);
      return res.status(200).json({ claims });
    } catch (err) {
      return next(err);
    }
  }

  async function requestClarification(req, res, next) {
    try {
      const claim = await claimService.requestClarification({
        claimId: req.params.id,
        finderId: req.user.id,
        question: req.body.question,
      });
      return res.status(200).json({ claim });
    } catch (err) {
      return next(err);
    }
  }

  async function replyClarification(req, res, next) {
    try {
      const claim = await claimService.replyClarification({
        claimId: req.params.id,
        claimantId: req.user.id,
        answer: req.body.answer,
      });
      return res.status(200).json({ claim });
    } catch (err) {
      return next(err);
    }
  }

  async function reviewClaim(req, res, next) {
    try {
      const claim = await claimService.reviewClaim({
        claimId: req.params.id,
        reviewerId: req.user.id,
        status: req.body.status,
      });
      return res.status(200).json({ claim });
    } catch (err) {
      return next(err);
    }
  }

  async function confirmHandoff(req, res, next) {
    try {
      const result = await claimService.confirmHandoff({
        itemId: req.params.id,
        finderId: req.user.id,
        code: req.body.code,
      });
      return res.status(200).json(result);
    } catch (err) {
      return next(err);
    }
  }

  async function resolveItem(req, res, next) {
    try {
      const item = await claimService.resolveItem({
        itemId: req.params.id,
        ownerId: req.user.id,
      });
      return res.status(200).json({ item });
    } catch (err) {
      return next(err);
    }
  }

  return {
    createClaim,
    listItemClaims,
    listMyClaims,
    requestClarification,
    replyClarification,
    reviewClaim,
    confirmHandoff,
    resolveItem,
  };
}
