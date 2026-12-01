import * as svc from '../season/seasonService.js';
import { getCareer, careerDto, upgradeFacility } from '../season/seasonService.js';

const id = (req, k = 'id') => Number(req.params[k]);

export async function create(req, res) { res.status(201).json(await svc.createSeason(Number(req.body.auctionId), req.user)); }
export async function listForAuction(req, res) { res.json({ seasons: await svc.listSeasons(Number(req.params.auctionId), req.user) }); }
export async function view(req, res) { res.json(await svc.seasonView(id(req), req.user)); }
export async function stats(req, res) { res.json(await svc.seasonStats(id(req), req.user)); }
export async function squad(req, res) { res.json(await svc.squadView(id(req), req.user, req.query.team)); }
export async function setXI(req, res) { res.json(await svc.setXI(id(req), req.user, req.body)); }
export async function resetXI(req, res) { res.json(await svc.resetXIChoice(id(req), req.user)); }
export async function sponsor(req, res) { res.json({ sponsor: await svc.chooseSponsor(id(req), req.user, req.body.sponsorId) }); }
export async function advance(req, res) { res.json(await svc.advance(id(req), req.user, req.body.mode)); }
export async function remove(req, res) { res.json(await svc.deleteSeason(id(req), req.user)); }
export async function match(req, res) { res.json(await svc.getMatch(id(req), id(req, 'fid'), req.user)); }
export async function startMatch(req, res) { res.json(await svc.startMatch(id(req), id(req, 'fid'), req.user)); }
export async function action(req, res) { res.json(await svc.matchAction(id(req), id(req, 'fid'), req.user, req.body)); }
export async function quickSim(req, res) { res.json(await svc.quickSim(id(req), id(req, 'fid'), req.user)); }
export async function career(req, res) { res.json({ career: careerDto(await getCareer(req.user.id)) }); }
export async function upgrade(req, res) { res.json({ career: await upgradeFacility(req.user.id, req.body.kind) }); }
