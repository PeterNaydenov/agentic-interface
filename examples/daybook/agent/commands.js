import {
  exact, validChange, validCreation, validDueDate, validKey, validMove,
  validRestore, validTargets, validTitle, validTop
} from '../src/model.js'

const filters = ['All', 'Open', 'Completed']
export const validFilter = (input) => exact(input, 'filter') && filters.includes(input.filter)

function targets(input, ...fields) {
  return (exact(input, 'selection', ...fields) && validKey(input.selection)) ||
    (exact(input, 'ids', ...fields) && validTargets(input.ids)) ||
    (exact(input, 'titles', ...fields) && validTargets(input.titles))
}

function completion(input) {
  return typeof input?.completed === 'boolean' &&
    (targets(input, 'completed') ||
      (targets(input, 'completed', 'filter') && filters.includes(input.filter)))
}

// Only these reviewed bindings can be invoked. Never dispatch a name from JSON.
function command(binding, check, validate, guidedCheck, scope = 'application') {
  return { binding, check, validate, guidedCheck, scope }
}

export const commands = {
  'todos.create': command('createTodo', 'todoSaved', validTitle, 'rowVisible'),
  'todos.createMany': command('createMany', 'groupSaved', validCreation),
  'todos.restore': command('restore', 'rowsRestored', validRestore),
  'todos.setCompleted': command('setCompleted', 'stateSaved', validChange, 'rowVisible'),
  'todos.moveToTop': command('moveToTop', 'firstSaved', validTop),
  'todos.moveAfter': command('moveAfter', 'orderSaved', validMove),
  'todos.setCompletedMany': command('setCompletedMany', 'batchSaved', completion),
  'todos.setDueDate': command('setDueDate', 'dueDateSaved',
    (input) => targets(input, 'dueDate') && validDueDate(input.dueDate)),
  'todos.deleteMany': command('deleteMany', 'batchDeleted', (input) => targets(input)),
  'todos.filter': command('selectFilter', 'filterVisible', validFilter, 'filterVisible', 'instance')
}
