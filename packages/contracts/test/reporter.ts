import type { Reporter } from 'vitest/reporters'

export default class ContractReporter implements Reporter {
  onTestRunEnd: NonNullable<Reporter['onTestRunEnd']> = (modules, unhandledErrors) => {
    const tests = modules.flatMap(module => [...module.children.allTests()])
    const failed = tests.filter(test => test.result().state === 'failed')
    const errors = [
      ...failed.map(test => ({ name: test.fullName, message: test.result().errors?.map(error => error.message).join('; ') })),
      ...modules.flatMap(module => [module, ...module.children.allSuites()].flatMap(suite => suite.errors().map(error => ({ name: module.moduleId, message: error.message })))),
      ...unhandledErrors.map(error => ({ name: error.name, message: error.message })),
    ]
    if (errors.length) console.error(errors.map(error => `ERROR ${error.name} seed=1 week=1: ${error.message}`.replace(/\s+/g, ' ')).join(' | '))
    const passed = tests.filter(test => test.result().state === 'passed').length
    console.log(`Tests ${passed} passed, ${failed.length} failed, ${tests.length - passed - failed.length} skipped; ${modules.length} files; ${errors.length} errors`)
  }
}
